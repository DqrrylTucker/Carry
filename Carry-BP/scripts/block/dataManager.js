/**
 * @license MIT
 * Copyright (c) 2026 DarrylTucker
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { world, system, StructureSaveMode, EntityComponentTypes, EquipmentSlot } from "@minecraft/server";
import { carryEntityData } from "../entity/carry";
import { managePlayerData } from "../player/dataManager";
import { excludeEntities, horizontalDoubleBlocks, verticalDoubleBlocks } from "../utils/db";

export const blockData = new Map();

export function saveBlock(player, block, e) {
    if (carryEntityData.has(player.id) ||
        player.isGliding || player.isEmoting || !player.isSneaking // Gliding yapıyor, emoji kullanıyor veya eğilmiyorsa
    ) return;

    const selectedSlot = player.selectedSlotIndex;
    const mainHand = player.getComponent("minecraft:inventory").container.getItem(selectedSlot);
    const offHand = player.getComponent(EntityComponentTypes.Equippable)?.getEquipment(EquipmentSlot.Offhand);

    if (!mainHand && !offHand) {
        const identifier = "blockId:" + player.id;
        e.cancel = true;
        system.run(() => {
            if (world.structureManager.get(identifier)) return; // zaten kayıtlı varsa geri dön

            const entityBlock = player.dimension.spawnEntity("carry_throw:block", player.location);
            try { entityBlock.triggerEvent(block.typeId.split(":")[1]); } catch { }

            carryEntityData.set(player.id, { id: entityBlock.id, typeId: entityBlock.typeId });
            blockData.set(player.id, { id: entityBlock.id, typeId: block.typeId });

            managePlayerData({ Player: player, Target: entityBlock });
            player.playSound("mob.chicken.plop");

            if (horizontalDoubleBlocks.has(block.typeId))
                saveHorizontalBlock(player, block, identifier);
            else if (verticalDoubleBlocks.has(block.typeId))
                saveVerticalBlock(player, block, identifier);

            if (!world.structureManager.get(identifier)) {
                world.structureManager.createFromWorld(
                    identifier,
                    player.dimension, block.location, block.location,
                    { saveMode: StructureSaveMode.World, includeBlocks: true, includeEntities: false }
                );
            }

            const container = block.getComponent("minecraft:inventory")?.container;

            if (container)
                for (let i = 0; i < container.size; i++)
                    container.setItem(i, undefined);

            block.setType("minecraft:air");
            block.setType("minecraft:air"); // iç içe geçmiş bir blok olabileceği için iki kere air yapıyorum
        });
    }
}

function saveHorizontalBlock(player, block, identifier) {
    const beds = new Set([
        "minecraft:bed",
        "minecraft:straw_bed",
    ]);

    if (beds.has(block.typeId)) {
        const perm = block.permutation;
        const isHead = perm.getState("head_piece_bit");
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
        const multiplier = isHead ? -1 : 1;

        const sideLoc = {
            x: block.location.x + (offset.x * multiplier),
            y: block.location.y,
            z: block.location.z + (offset.z * multiplier)
        };

        const sideBlock = player.dimension.getBlock(sideLoc);
        const sideDirection = sideBlock.permutation.getState("minecraft:cardinal_direction") ?? sideBlock.permutation.getState("direction");

        if (block.typeId === sideBlock.typeId && sideDirection === direction) {
            const from = {
                x: Math.min(block.location.x, sideLoc.x),
                y: block.location.y,
                z: Math.min(block.location.z, sideLoc.z)
            };
            const to = {
                x: Math.max(block.location.x, sideLoc.x),
                y: block.location.y,
                z: Math.max(block.location.z, sideLoc.z)
            };

            world.structureManager.createFromWorld(
                identifier,
                player.dimension,
                from,
                to,
                {
                    saveMode: StructureSaveMode.World,
                    includeBlocks: true,
                    includeEntities: false
                }
            );
        }
    }

    else {
        const blockLocs = [
            { x: block.location.x + 1, y: block.location.y, z: block.location.z },
            { x: block.location.x, y: block.location.y, z: block.location.z - 1 },
            { x: block.location.x, y: block.location.y, z: block.location.z + 1 },
            { x: block.location.x - 1, y: block.location.y, z: block.location.z }
        ];

        const blockDirection = block.permutation.getState("minecraft:cardinal_direction");

        for (const blockLoc of blockLocs) {
            const sideBlock = player.dimension.getBlock(blockLoc);
            const sideDirection = sideBlock.permutation.getState("minecraft:cardinal_direction");
            const container = sideBlock.getComponent("minecraft:inventory")?.container;

            if (
                !container || container.size !== 54 || // çift sandıkların boyutu 54 olduğu için güvenli kontrol
                block.typeId !== sideBlock.typeId ||
                blockDirection !== sideDirection
            ) continue;

            for (let i = 0; i < container.size; i++) container.setItem(i, undefined);

            world.structureManager.createFromWorld(
                identifier,
                player.dimension, block.location, blockLoc,
                { saveMode: StructureSaveMode.World, includeBlocks: true, includeEntities: false }
            );

            sideBlock.setType("minecraft:air");
            break;
        }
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
        player.dimension,
        block.location,
        otherLoc,
        {
            saveMode: StructureSaveMode.World,
            includeBlocks: true,
            includeEntities: false
        }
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
    if (target.typeId !== "carry_throw:block") return;

    const identifier = "blockId:" + player.id;
    if (!world.structureManager.get(identifier)) {
        target.remove();
        return;
    }

    let entityBlockDuration = 0;
    const tolerance = 5;
    system.run(() => target.triggerEvent("blockSize:big"));

    const runIntervalId = system.runInterval(() => {
        if (!target.isValid) {
            system.clearRun(runIntervalId);
            return;
        }

        if (target.location.y > 319 || target.location.y < -63) return;

        const block = target.dimension.getBlock(target.location);
        if (!block || !block?.isValid) return;

        const excludeTypes = excludeEntities.slice(9);

        if (!target.isOnGround) { // Bloğun hasar verebilmesi için
            for (const entity of target.dimension.getEntities({ excludeTypes: excludeTypes, location: target.location, maxDistance: 1 }))
                entity.applyDamage(1);
            return;
        }

        block.dimension.runCommand(`setblock ${block.x} ${block.y} ${block.z} air destroy`); // Güvenli bir şekilde kırıyorum

        if (entityBlockDuration >= tolerance) {
            try {
                world.structureManager.place(
                    identifier,
                    target.dimension, block.location, block.location
                );

                world.structureManager.delete(identifier);
                target.remove();
            } catch { }
        }
        else entityBlockDuration++;
    });
}