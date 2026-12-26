/**
 * @license MIT
 * Copyright (c) 2026 DarrylTucker
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { world, system, StructureSaveMode, EntityComponentTypes, ItemStack } from "@minecraft/server";
import { carryEntityData } from "../entity/carry";
import { managePlayerData } from "../player/dataManager";
import { excludeEntities, horizontalDoubleBlocks } from "../utils/db";

export const blockData = new Map();

export function saveBlock(player, block, e) {
    if (carryEntityData.has(player.id) ||
        player.isGliding || player.isEmoting || !player.isSneaking
    ) return;

    const identifier = "blockId:" + player.id;
    e.cancel = true;

    system.run(() => {
        if (world.structureManager.get(identifier)) return; // zaten kayıtlı varsa geri dön
        const entityBlock = player.dimension.spawnEntity("carry_throw:block", player.location);

        // Eklemediğim blok dokuları olduğu için try-catch
        try { entityBlock.triggerEvent(block.typeId.split(":")[1]); } catch { }

        carryEntityData.set(player.id, { id: entityBlock.id, typeId: entityBlock.typeId });
        blockData.set(player.id, { id: entityBlock.id });

        managePlayerData({ Player: player, Target: entityBlock });
        player.playSound("mob.chicken.plop");

        if (horizontalDoubleBlocks.has(block.typeId))
            saveHorizontalBlock(player, block, identifier);
        else if (block.permutation.getState("upper_block_bit"))
            saveVerticalBlock(player, block, identifier);
        else
            world.structureManager.createFromWorld(
                identifier,
                player.dimension, block.location, block.location,
                { saveMode: StructureSaveMode.World, includeBlocks: true, includeEntities: false }
            );

        const container = block.getComponent(EntityComponentTypes.Inventory)?.container;

        if (container) // Depolayıcı bloklar eşyaları yere düşürmesin diye boşaltma
            for (let i = 0; i < container.size; i++)
                container.setItem(i, undefined);

        // iç içe geçmiş bir blok olabileceği için iki kere air yapıyorum
        block.setType("minecraft:air");
        block.setType("minecraft:air");
    });
}

function saveHorizontalBlock(player, block, identifier) {
    if (block.typeId === "minecraft:bed" || block.typeId === "minecraft:straw_bed") {
        const perm = block.permutation;
        const isHead = perm.getState("head_piece_bit"); // Yatağın yastık kısmını al

        // Soldaki state'ti boş ise sağdakine geç
        const direction = perm.getState("minecraft:cardinal_direction") ?? perm.getState("direction");

        const dirOffsets = {
            0: { x: 0, z: 1 },
            "south": { x: 0, z: 1 },

            1: { x: -1, z: 0 },
            "west": { x: -1, z: 0 },

            2: { x: 0, z: -1 },
            "north": { x: 0, z: -1 },

            3: { x: 1, z: 0 },
            "east": { x: 1, z: 0 }
        };

        const offset = dirOffsets[direction];
        const multiplier = isHead ? -1 : 1; // Yastık kısmı ise -1 ayak kısmı ise 1

        const sideLoc = {
            x: block.location.x + (offset.x * multiplier),
            y: block.location.y,
            z: block.location.z + (offset.z * multiplier)
        }; // Diğer yatağın yönünü bul

        const sideBlock = player.dimension.getBlock(sideLoc);
        const sideDirection = sideBlock.permutation.getState("minecraft:cardinal_direction") ?? sideBlock.permutation.getState("direction");

        if (block.typeId === sideBlock.typeId && sideDirection === direction) {
            world.structureManager.createFromWorld(
                identifier,
                player.dimension,
                { x: Math.min(block.location.x, sideLoc.x), y: block.location.y, z: Math.min(block.location.z, sideLoc.z) },
                { x: Math.max(block.location.x, sideLoc.x), y: block.location.y, z: Math.max(block.location.z, sideLoc.z) },
                { saveMode: StructureSaveMode.World, includeBlocks: true, includeEntities: false }
            );
        }
        return;
    }

    const blockDir = block.permutation.getState("minecraft:cardinal_direction");

    let sideLocs = [];
    if (blockDir === "north" || blockDir === "south")
        sideLocs = [
            { x: block.location.x + 1, y: block.location.y, z: block.location.z },
            { x: block.location.x - 1, y: block.location.y, z: block.location.z }
        ];

    else if (blockDir === "east" || blockDir === "west")
        sideLocs = [
            { x: block.location.x, y: block.location.y, z: block.location.z + 1 },
            { x: block.location.x, y: block.location.y, z: block.location.z - 1 }
        ];

    const blockContainer = block.getComponent(EntityComponentTypes.Inventory)?.container;

    if (blockContainer.size > 27)
        for (const sideLoc of sideLocs) {
            const sideBlock = player.dimension.getBlock(sideLoc);
            if (sideBlock.typeId !== block.typeId) continue;

            const sideContainer = sideBlock.getComponent(EntityComponentTypes.Inventory)?.container;

            let testSlot = 0;
            for (let i = 0; i < blockContainer.size; i++)
                if (!blockContainer.getItem(i)) {
                    testSlot = i;
                    break;
                }

            const originalItem = blockContainer.getItem(testSlot); // İçindeki eşyaları koru
            // İkili sandık olup olmadığını test etmek için benzersiz bariyer eşyası üret
            const identifierItem = "19FB6rDKGOtEzw2hXTu6VMsJxUIheoGbAaRKyg7YyY84BTRiC3";
            const testItem = new ItemStack("minecraft:barrier", 1);
            testItem.nameTag = identifierItem;

            blockContainer.setItem(testSlot, testItem);

            const checkItem = sideContainer.getItem(testSlot);

            blockContainer.setItem(testSlot, originalItem); // İçindeki eşyaları set et

            // Eğer benzersiz bariyer eşyası yanındaki sandığa geçemediyse atla
            if (checkItem?.typeId !== "minecraft:barrier" || checkItem?.nameTag !== identifierItem) continue;

            world.structureManager.createFromWorld(
                identifier,
                player.dimension, block.location, sideLoc,
                { saveMode: StructureSaveMode.World, includeBlocks: true, includeEntities: false }
            );

            for (let i = 0; i < sideContainer.size; i++) sideContainer.setItem(i, undefined);

            sideBlock.setType("minecraft:air");
            break;
        }

    else
        world.structureManager.createFromWorld(
            identifier,
            player.dimension, block.location, block.location,
            { saveMode: StructureSaveMode.World, includeBlocks: true, includeEntities: false }
        );
}

function saveVerticalBlock(player, block, identifier) {
    const isUpper = block.permutation.getState("upper_block_bit");

    const otherLoc = {
        x: block.location.x,
        y: block.location.y + (isUpper ? -1 : 1),
        z: block.location.z
    };

    const otherBlock = player.dimension.getBlock(otherLoc);

    if (otherBlock.typeId !== block.typeId) return;

    world.structureManager.createFromWorld(
        identifier,
        player.dimension, block.location, otherLoc,
        { saveMode: StructureSaveMode.World, includeBlocks: true, includeEntities: false }
    );

    if (isUpper) { // Eşya düşürme ihtimaline karşı
        block.setType("minecraft:air");
        otherBlock.setType("minecraft:air");
        return;
    }
    otherBlock.setType("minecraft:air");
    block.setType("minecraft:air");
}

export function placeBlock(player, target) {
    if (target?.typeId !== "carry_throw:block") return;

    const identifier = "blockId:" + player.id;

    if (!world.structureManager.get(identifier)) return;

    let duration = 0;
    const tolerance = 7;
    system.run(() => target.triggerEvent("blockSize:big"));

    const runIntervalId = system.runInterval(() => {
        if (!target.isValid) {
            system.clearRun(runIntervalId);
            return;
        }

        const { min, max } = target.dimension.heightRange;

        if (target.location.y < min || target.location.y > max) return;

        const block = target.dimension.getBlock({ x: target.location.x, y: target.location.y + 0.5, z: target.location.z });
        if (!block || !block?.isValid) return;

        const excludeTypes = excludeEntities.slice(9);

        if (!target.isOnGround) { // Bloğun hasar verebilmesi için
            for (const entity of target.dimension.getEntities({ excludeTypes: excludeTypes, location: target.location, maxDistance: 1 }))
                entity.applyDamage(1);
            return;
        }

        if (duration >= tolerance) {
            block.dimension.runCommand(`setblock ${block.x} ${block.y} ${block.z} air destroy`); // Güvenli bir şekilde kır

            // Tolerans kullanarak blok katı bir bloğun üstünde ise bloğu koyduktan sonra verileri temizle
            try {
                world.structureManager.place(
                    identifier,
                    target.dimension, block.location, block.location
                );

                world.structureManager.delete(identifier);
                target.remove();
            }
            catch { }
        }
        else duration++;
    });
}

export async function forcePlaceBlock(player, blockLocation, dimension) {
    if (!world.structureManager.get("blockId:" + player.id)) return;

    const block = dimension.getBlock(blockLocation);

    if (!block || !block.isValid) return;

    const spawnEntityBlock = dimension.spawnEntity("carry_throw:block", { x: blockLocation.x, y: blockLocation.y + 1, z: blockLocation.z });

    placeBlock(player, spawnEntityBlock);
}