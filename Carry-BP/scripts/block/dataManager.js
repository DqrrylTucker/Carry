/**
 * @license MIT
 * Copyright (c) 2026 DarrylTucker
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { world, system, StructureSaveMode, EntityComponentTypes } from "@minecraft/server";
import { carryEntityData } from "../entity/carry";
import { managePlayerData } from "../player/dataManager";
import { excludeEntities, horizontalDoubleBlocks, verticalDoubleBlocks } from "../utils/db";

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
        blockData.set(player.id, { id: entityBlock.id, typeId: block.typeId });

        managePlayerData({ Player: player, Target: entityBlock });
        player.playSound("mob.chicken.plop");

        if (horizontalDoubleBlocks.has(block.typeId))
            saveHorizontalBlock(player, block, identifier);
        else if (verticalDoubleBlocks.has(block.typeId))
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

    const blockLocs = [
        { x: block.location.x + 1, y: block.location.y, z: block.location.z },
        { x: block.location.x, y: block.location.y, z: block.location.z - 1 },
        { x: block.location.x, y: block.location.y, z: block.location.z + 1 },
        { x: block.location.x - 1, y: block.location.y, z: block.location.z }
    ];

    const blockContainer = block.getComponent(EntityComponentTypes.Inventory).container;

    for (const blockLoc of blockLocs) {
        const sideBlock = player.dimension.getBlock(blockLoc);
        const sideContainer = sideBlock.getComponent(EntityComponentTypes.Inventory)?.container;

        if (blockContainer.size > 27) { // çift sandıkların boyutu 54 olduğu için güvenli kontrol
            if (sideBlock.typeId !== block.typeId || sideContainer?.size < 27) continue;
            world.structureManager.createFromWorld(
                identifier,
                player.dimension, block.location, blockLoc,
                { saveMode: StructureSaveMode.World, includeBlocks: true, includeEntities: false }
            );
            for (let i = 0; i < sideContainer.size; i++) sideContainer.setItem(i, undefined);
            sideBlock.setType("minecraft:air");
        }

        else {
            world.structureManager.createFromWorld(
                identifier,
                player.dimension, block.location, block.location,
                { saveMode: StructureSaveMode.World, includeBlocks: true, includeEntities: false }
            );
        }
        break;
    }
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

        const block = target.dimension.getBlock(target.location);
        if (!block || !block?.isValid) return;

        const excludeTypes = excludeEntities.slice(9);

        if (!target.isOnGround) { // Bloğun hasar verebilmesi için
            for (const entity of target.dimension.getEntities({ excludeTypes: excludeTypes, location: target.location, maxDistance: 1 }))
                entity.applyDamage(1);
            return;
        }

        block.dimension.runCommand(`setblock ${block.x} ${block.y} ${block.z} air destroy`); // Güvenli bir şekilde kırıyorum

        if (duration >= tolerance) {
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

export function forcePlaceBlock(player, blockLocation, dimension) {
    if (!world.structureManager.get("blockId:" + player.id)) return;
    
    const block = dimension.getBlock(blockLocation);

    console.warn("A");

    if (!block || !block.isValid) return;

    const spawnEntityBlock = dimension.spawnEntity("carry_throw:block", { x: blockLocation.x, y: blockLocation.y + 1, z: blockLocation.z });

    placeBlock(player, spawnEntityBlock);
}