/**
 * @license MIT
 * Copyright (c) 2026 DarrylTucker
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { world, system, EquipmentSlot, EntityComponentTypes } from "@minecraft/server";
import { UnlockAbilityManager, UseAbilityManager } from "../player/ability";
import { managePlayerData } from "../player/dataManager";
import { entityProperties, excludeBlocks, excludeEntities, sounds } from "../utils/db";
import { addEntityRide, clearEntityRide, riderData } from "./ride";
import { placeBlock } from "../block/dataManager";

export const carryEntityData = new Map();

class EntityComponentManager {
    constructor(player, entity) {
        this.player = player;
        this.rot = this.player.getRotation();
        this.entity = entity;

        const { min, max } = this.entity.dimension.heightRange;

        this.isHeightRange = this.entity.location.y < min || this.entity.location.y >= max;
    }

    entityHealthShow() { if (!carryEntityData.get(this.player.id)?.power) this.player.onScreenDisplay.setActionBar("[ " + (carryEntityData.get(this.player.id).health ?? 0.50) + " ]"); }

    suffocationBlock() {
        if (this.isHeightRange) return;

        const distance = 0.10;

        const blockLocs = [
            { x: this.entity.location.x + distance, y: this.entity.location.y, z: this.entity.location.z },
            { x: this.entity.location.x - distance, y: this.entity.location.y, z: this.entity.location.z },

            { x: this.entity.location.x, y: this.entity.location.y, z: this.entity.location.z + distance },
            { x: this.entity.location.x, y: this.entity.location.y, z: this.entity.location.z - distance },
        ];

        for (const b of blockLocs) {
            if (b.y > 319 || b.y < -63) continue;

            const block = this.entity.dimension.getBlock({ x: b.x, y: b.y, z: b.z });
            if (excludeBlocks.has(block?.typeId)) continue;

            const direction = this.player.getViewDirection();
            this.player.applyKnockback({ x: -direction.x, z: -direction.z }, -50);
        }
    }

    useEntityProperties() {
        if (this.isHeightRange) return;

        const entityProperty = entityProperties.find(e => e.typeId === this.entity.typeId);
        const effectDuration = 7;

        if (!this.entity.getComponent(EntityComponentTypes.IsBaby) && entityProperty?.weight)
            this.player.addEffect("slowness", effectDuration, { amplifier: entityProperty.weight, showParticles: false });

        if (entityProperty?.wallClimber) {
            const distance = 0.50;

            const blockLocs = [
                { x: this.player.location.x + distance, y: this.player.location.y, z: this.player.location.z },
                { x: this.player.location.x - distance, y: this.player.location.y, z: this.player.location.z },

                { x: this.player.location.x, y: this.player.location.y, z: this.player.location.z + distance },
                { x: this.player.location.x, y: this.player.location.y, z: this.player.location.z - distance }
            ];

            for (const b of blockLocs) {
                const block = this.player.dimension.getBlock({ x: b.x, y: b.y, z: b.z });
                if (excludeBlocks.has(block?.typeId)) continue;

                if (this.rot.x <= -45) this.player.addEffect("levitation", effectDuration, { amplifier: 2, showParticles: false });
            }
        }

        else if (entityProperty?.freezer)
            this.player.addEffect("freezing", effectDuration, { amplifier: 1, showParticles: false });

        else if (this.player.isFalling && entityProperty?.glider)
            this.player.addEffect("slow_falling", effectDuration, { amplifier: 1, showParticles: false });

        else if (this.rot.x <= -45 && entityProperty?.levitator)
            this.player.addEffect("levitation", effectDuration, { amplifier: 2, showParticles: false });

        else if (entityProperty?.medic)
            this.player.addEffect("regeneration", effectDuration, { amplifier: 3, showParticles: false });

        else if (entityProperty?.oozing)
            this.player.addEffect("oozing", effectDuration, { amplifier: 3, showParticles: false });

        else if (
            entityProperty?.aggressive &&
            this.player.getGameMode() !== "Creative" &&
            !this.entity.getComponent(EntityComponentTypes.IsTamed)
        ) {
            this.entity.dimension.spawnParticle("minecraft:villager_angry", this.entity.location);
            this.entity.dimension.playSound("mob.cat.hiss", this.entity.location);
            this.player.applyDamage(1, { cause: "entityAttack", damagingEntity: this.entity });
        }
    }

    disableDimensionChange() {
        if (this.isHeightRange) return;

        const entityBlockLocs = [
            { x: this.entity.location.x + 1, y: this.entity.location.y, z: this.entity.location.z },
            { x: this.entity.location.x - 1, y: this.entity.location.y, z: this.entity.location.z },

            { x: this.entity.location.x, y: this.entity.location.y, z: this.entity.location.z + 1 },
            { x: this.entity.location.x, y: this.entity.location.y, z: this.entity.location.z - 1 },

            { x: this.entity.location.x, y: this.entity.location.y + 1, z: this.entity.location.z },
            { x: this.entity.location.x, y: this.entity.location.y - 1, z: this.entity.location.z }
        ];

        for (const entityBlockLoc of entityBlockLocs) {
            const block = this.player.dimension.getBlock(entityBlockLoc);
            if (!block || !block.isValid) continue;

            if (this.entity.typeId === "carry_throw:block" && (block.typeId === "minecraft:portal" || block.typeId === "minecraft:end_portal")) {
                managePlayerData({ Player: this.player, carryDelete: true });
                placeBlock(this.player, this.entity);
            }
        }
    }
}

export function entityCarrying() {
    if (carryEntityData.size === 0) return;

    for (const [playerId, entityId] of carryEntityData) {
        const player = world.getEntity(playerId);
        const entity = world.getEntity(entityId.id);

        player.addEffect("weakness", 7, { amplifier: 255, showParticles: false }); // Oyuncu taşıdığı mob'a hasar vermesin

        const mainHand = player.getComponent(EntityComponentTypes.Inventory).container.getItem(player.selectedSlotIndex);
        const offHand = player.getComponent(EntityComponentTypes.Equippable)?.getEquipment(EquipmentSlot.Offhand);
        const gamemode = player.getGameMode();

        if (player.isSprinting || player.isEmoting || mainHand || offHand || gamemode === "Spectator" || !entity || !entity.isValid) {
            if (entity && entity.typeId === "carry_throw:block")
                placeBlock(player, entity);

            player.playSound(sounds.carry.mobDropped, { volume: 1 });
            managePlayerData({ Player: player, Target: entity, carryDelete: true });
            return;
        }

        const playerLoc = player.location;
        const distance = 0.75;
        const carryHeight = player.isSneaking ? 0.85 : 1.27; // Oyuncunun eğilip eğilmediğine göre yüksekliği ayarladım

        const headPos = player.getHeadLocation();
        const viewDir = player.getViewDirection();

        const targetFacingLocation = {
            x: headPos.x + viewDir.x * 5,
            y: headPos.y + viewDir.y * 5,
            z: headPos.z + viewDir.z * 5
        }; // Taşınan, taşıyıcının baktığı yöne baksın

        const targetLoc = {
            x: playerLoc.x + (viewDir.x * distance),
            y: (playerLoc.y + carryHeight) + (viewDir.y * distance),
            z: playerLoc.z + (viewDir.z * distance)
        };

        entity.teleport(targetLoc, { facingLocation: targetFacingLocation });

        const manager = new EntityComponentManager(player, entity);
        manager.entityHealthShow(); // Taşınan mob'un canını göster
        manager.suffocationBlock(); // Blok içine sıkışmasını engellemek için
        manager.useEntityProperties(); // Mob'un özelliklerini kullanma (ağırlık, dondurma efektleri vb.)
        manager.disableDimensionChange(); // Taşınan bloğun boyut değiştirmesini engelleme
    }
}

export function powerCount({ Player, EventCancel } = {}) {
    if (EventCancel) { // Switch mantığı
        if (Player.isSneaking) return;
        EventCancel.cancel = true;

        const data = carryEntityData.get(Player.id);
        data.powerCount = data.powerCount ? null : true;
        return;
    }

    if (carryEntityData.size === 0) return;

    for (const [playerId, data] of carryEntityData) {
        const player = world.getEntity(playerId);

        data.power = data.power ?? 0;

        if (data.powerCount && data.power < 10) {
            system.run(() => player.playSound(sounds.carry.powerCount, { pitch: 2 }));
            data.power = data.power + 1;
        }

        if (data.power === 0) continue; // Güç 0 olduğunda sürekli eğilince playsound'u çıkarmasını engelleme

        if (player.isSneaking) {
            data.power = null;
            data.powerCount = null;

            player.playSound(sounds.carry.powerCanceled);
            continue;
        }

        system.run(() => player.onScreenDisplay.setActionBar(`[ ${data.power}§f ]`));
    }
}

export function takeEntity(player, target, e) {
    const excludeTypes = excludeEntities.slice(9);

    if (
        carryEntityData.has(player.id) ||
        carryEntityData.get(player.id)?.id === target.id ||
        world.getAllPlayers().some(p => carryEntityData.get(p.id)?.id === target.id) ||
        excludeTypes.includes(target.typeId) ||
        player.isGliding || player.isEmoting || !player.isSneaking ||
        riderData.has(target.id) && target.typeId === "minecraft:player"
    ) return;

    e.cancel = true;

    const mainHand = player.getComponent(EntityComponentTypes.Inventory).container.getItem(player.selectedSlotIndex);
    const offHand = player.getComponent(EntityComponentTypes.Equippable)?.getEquipment(EquipmentSlot.Offhand);

    if (!mainHand && !offHand) {
        const targetHealth = target.getComponent(EntityComponentTypes.Health)?.currentValue.toFixed(1); // Küsarıtlı can çıkabileceği için toFixed ile düzeltiyorum

        carryEntityData.set(player.id, { id: target.id, typeId: target.typeId, health: targetHealth });

        const unlockAbilityManager = new UnlockAbilityManager(player);
        unlockAbilityManager.enderman();

        clearEntityRide(target);
        managePlayerData({ Player: player, Target: target });
        system.run(() => {
            const useAbilityManager = new UseAbilityManager({ Player: player, Target: target });

            useAbilityManager.phantom();
            player.playSound(sounds.carry.mobTake)
        });
        return;
    }

    system.run(() => {
        player.sendMessage({ rawtext: [{ text: "§c>> " }, { translate: "mob.carry.warn" }] });
        player.playSound(sounds.carry.mobCarryWarn);
    });
}

export function pushEntity(player, target, e) {
    const power = carryEntityData.get(player.id)?.power;
    e.cancel = true;

    managePlayerData({ Player: player, Target: target, carryDelete: true });
    placeBlock(player, target, e);

    if (power > 0) {
        const viewDirection = player.getViewDirection();
        const pushEntityLoc = { x: viewDirection.x * power, y: viewDirection.y * power, z: viewDirection.z * power };

        if (power > 2) pushEntityLoc.y = viewDirection.y * 2; // Çok yukarı uçmasın diye kontrol  

        const unlockAbilityManager = new UnlockAbilityManager(player);
        const useAbilityManager = new UseAbilityManager({ Player: player, ViewDirection: viewDirection, Power: power, Target: target, PushEntityLoc: pushEntityLoc });

        unlockAbilityManager.breeze();
        useAbilityManager.engine();

        target.typeId === "minecraft:player" ?
            system.runTimeout(() => {
                if (target && target.isValid)
                    target.applyImpulse(pushEntityLoc)
            }, 3) // milisaniye bekletiyorum çünkü teleport çakışması oluyor
            : target.applyImpulse(pushEntityLoc);

        player.playSound(sounds.carry.mobPush);
        return;
    }

    if (target.typeId !== "minecraft:player") addEntityRide({ Player: player, Target: target });
}