/**
 * @license MIT
 * Copyright (c) 2026 DarrylTucker
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { system, EntityDamageCause, EntityComponentTypes, world } from "@minecraft/server";
import { carryEntityData } from "../entity/carry";
import { addEntityRide, clearEntityCarrier, clearEntityRide } from "../entity/ride";
import { abilities, entityProperties, excludeEntities, texts } from "../utils/db";
import { blockData } from "../block/dataManager";
import { addonPermissions } from "../utils/init";

export const abilityData = new Map();

export class UnlockAbilityManager {
    constructor(player) {
        this.player = player;
        this.carryEntityData = carryEntityData.get(this.player.id);
        this.data = abilityData.get(this.player.id) ?? {};
    }

    unlockedAbilitySettings(unlockedAbilityText, abilityName) {
        const unlockedParticleLoc = {
            x: this.player.location.x,
            y: this.player.location.y + 1,
            z: this.player.location.z,
        };

        this.player.sendMessage({ rawtext: [{ text: ">>§a " }, { translate: unlockedAbilityText }] });
        this.player.dimension.spawnParticle("minecraft:totem_particle", unlockedParticleLoc);
        this.player.playSound("random.levelup", { volume: 1, pitch: 0.5 });

        // ----------------------------

        this.data[abilityName] = true;
        abilityData.set(this.player.id, this.data);
        this.player.setDynamicProperty(abilityName, true);
    }

    ghast(damageSource, hurtEntity) {
        if (this.data.ghast) return;

        if (
            damageSource.damagingProjectile?.typeId === "minecraft:arrow" &&
            damageSource.damagingEntity.id === hurtEntity.id
        ) system.run(() => this.unlockedAbilitySettings(texts.unlockedAbilities.ghast, abilities[0]));
    }

    breeze() {
        if (this.data.breeze) return;

        const rot = this.player.getRotation();
        if (rot.x <= -45) {
            this.data.AUS_breeze = (this.data.AUS_breeze ?? 0) + 1;
            abilityData.set(this.player.id, this.data);
        }

        if (this.data.AUS_breeze === 3)
            system.run(() => this.unlockedAbilitySettings(texts.unlockedAbilities.breeze, abilities[1]));
    }

    enderman() {
        if (this.data.enderman) return;

        if (this.carryEntityData.typeId === "minecraft:enderman")
            system.run(() => this.unlockedAbilitySettings(texts.unlockedAbilities.enderman, abilities[2]));
    }

    creeper(e) {
        if (this.data.creeper) return;
        e.cancel = true;

        system.run(() => this.unlockedAbilitySettings(texts.unlockedAbilities.creeper, abilities[3]));
    }

    snowgolem(damageSource, hurtEntity) {
        if (this.data.snowgolem) return;

        if (damageSource.cause === "freezing" && carryEntityData.get(hurtEntity.id)?.typeId === "minecraft:snow_golem")
            system.run(() => this.unlockedAbilitySettings(texts.unlockedAbilities.snowgolem, abilities[4]));
    }

    blaze(damageSource) {
        if (this.data.blaze) return;

        if (damageSource.damagingEntity?.typeId === "minecraft:blaze" && damageSource.cause === "projectile")
            system.run(() => this.unlockedAbilitySettings(texts.unlockedAbilities.blaze, abilities[5]));
    }

    warden(damageSource) {
        if (this.data.warden) return;

        if (damageSource.cause === "drowning")
            system.run(() => this.unlockedAbilitySettings(texts.unlockedAbilities.warden, abilities[6]));
    }

    potato(block) {
        if (this.data.potato) return;

        if (block.typeId === "minecraft:potatoes")
            system.run(() => this.unlockedAbilitySettings(texts.unlockedAbilities.potato, abilities[7]));
    }

    phantom(player) {
        if (this.data.phantom) return;

        if (player.isSleeping)
            system.run(() => this.unlockedAbilitySettings(texts.unlockedAbilities.phantom, abilities[8]));
    }
}


export class UseAbilityManager {
    constructor({ Player, ViewDirection, Power, Target, PushEntityLoc }) {
        this.target = Target;
        this.targetData = new Map();

        this.player = Player;
        this.ab = abilityData.get(this.player.id);
        this.viewDirection = ViewDirection;
        this.power = Power;

        this.pushEntityLoc = PushEntityLoc;
        this.entities = null;

        const { min, max } = this.target.dimension.heightRange;
        this.isHeightRange = this.target.location.y < min || this.target.location.y >= max;
    }

    engine() {
        const runTimeOutId = system.runTimeout(() => {
            if (!this.target || !this.target.isValid) {
                system.clearRun(runIntervalId);
                return;
            }

            if (this.isHeightRange) return;

            switch (this.ab.abilityPage) {
                case 0:
                    if (this.ab.ghast) this.ghast(true);
                    break;

                case 2:
                    if (this.ab.enderman) this.enderman();
                    break;

                case 3:
                    if (this.ab.creeper) this.creeper(null, null, true);
                    break;

                case 6:
                    if (this.ab.warden) this.warden(true);
                    break;

                case 7:
                    if (this.ab.potato) this.potato(true);
                    break;
            }
            system.clearRun(runIntervalId);
        }, this.power * 2);

        //----------------------------------------------------------

        const runIntervalId = system.runInterval(() => {
            if (!this.target || !this.target.isValid) {
                system.clearRun(runIntervalId);
                system.clearRun(runTimeOutId);
                return;
            }

            if (this.isHeightRange) return;

            this.entities = this.target.dimension.getEntities({
                location: this.target.location, maxDistance: 1.70, excludeTypes: excludeEntities.slice(1)
            }).filter(m => m.id !== this.target.id && m.id !== this.player.id);

            if (addonPermissions.rideMobs && !addonPermissions.ability) {
                this.normal(runIntervalId, runTimeOutId);
                return;
            }

            switch (this.ab.abilityPage) {
                case undefined:
                    this.normal(runIntervalId, runTimeOutId);
                    break;

                case 0:
                    if (this.ab.ghast) this.ghast();
                    break;

                case 1:
                    if (this.ab.breeze) this.breeze(runIntervalId, runTimeOutId);
                    break;

                case 3:
                    if (this.ab.creeper) this.creeper(runIntervalId, runTimeOutId);
                    break;

                case 4:
                    if (this.ab.snowgolem) this.snowgolem();
                    break;

                case 5:
                    if (this.ab.blaze) this.blaze();
                    break;

                case 6:
                    if (this.ab.warden) this.warden();
                    break;

                case 7:
                    if (this.ab.potato) this.potato();
                    break;
            }
        });
    }

    normal(startRun, endRun) {
        if (this.target.typeId !== "minecraft:player")
            addEntityRide({ Player: this.player, Target: this.target, StartRun: startRun, EndRun: endRun });
    }

    ghast(returnBom = null) {
        if (returnBom) {
            this.target.applyImpulse({ x: -this.pushEntityLoc.x, y: 0.50, z: -this.pushEntityLoc.z });
            return;
        }

        for (const entity of this.entities) {
            entity.applyDamage(4, {
                cause: EntityDamageCause.entityAttack,
                damagingEntity: this.player
            });
        }
    }

    breeze(startRun, endRun) {
        for (const mob of this.entities) {
            mob.applyImpulse({ x: this.viewDirection.x, y: this.power - 2, z: this.viewDirection.z + 2 });

            this.target.dimension.spawnParticle("minecraft:wind_explosion_emitter", this.target.location);
            this.target.dimension.playSound("wind_charge.burst", this.target.location);

            system.clearRun(startRun);
            system.clearRun(endRun);
            break;
        }
    }

    enderman() {
        this.player.teleport(this.target.location);
        system.runTimeout(() => this.player.playSound("mob.endermen.portal", { pitch: 1.2 }), 3);
    }

    creeper(startRun, endRun, exploding = null) {
        if (exploding) {
            const targetLoc = this.target.location;

            this.player.addEffect("resistance", 20, { amplifier: 255, showParticles: false });

            if (this.target.typeId !== "minecraft:player") this.target.remove();

            try {
                world.structureManager.delete("blockId:" + this.player.id);
                blockData.delete(this.player.id);
                this.player.dimension.createExplosion(targetLoc, 1, {
                    causesFire: false,
                    breaksBlocks: true,
                });
            } catch { }
            return;
        }

        if (!this.entities[0]) return;
        this.creeper(null, null, true);

        if (!startRun || !endRun) return;
        system.clearRun(startRun);
        system.clearRun(endRun);
    }

    snowgolem() {
        this.target.dimension.spawnParticle("minecraft:cauldron_explosion_emitter", this.target.location);
        this.target.addEffect("fire_resistance", 20, { amplifier: 255, showParticles: false });

        const blocksLoc = [
            { x: this.target.location.x, y: this.target.location.y, z: this.target.location.z },
            { x: this.target.location.x + 1, y: this.target.location.y, z: this.target.location.z },
            { x: this.target.location.x, y: this.target.location.y, z: this.target.location.z + 1 },

            { x: this.target.location.x, y: this.target.location.y + 1, z: this.target.location.z },
            { x: this.target.location.x + 1, y: this.target.location.y + 1, z: this.target.location.z },
            { x: this.target.location.x, y: this.target.location.y + 1, z: this.target.location.z + 1 }
        ];

        for (const blockLoc of blocksLoc) {
            const block = this.target.dimension.getBlock(blockLoc);

            if (block?.typeId === "minecraft:fire") block.setType("minecraft:air");
        }

        for (const entity of this.entities) {
            entity.addEffect("freezing", 500, { amplifier: 1 });
            entity.addEffect("slowness", 30, { amplifier: 255, showParticles: true });
        }
    }

    blaze() {
        this.target.addEffect("fire_resistance", 500, { amplifier: 255, showParticles: false });

        const blockLocs = [
            { x: this.target.location.x, y: this.target.location.y, z: this.target.location.z },
            { x: this.target.location.x + 1, y: this.target.location.y + 1, z: this.target.location.z + 1 },
        ];

        for (const blockLoc of blockLocs) {
            const block = this.target.dimension.getBlock(blockLoc);

            if (block?.typeId === "minecraft:air") block.setType("minecraft:fire");
        }

        for (let i = 0; i < 3; i++)
            this.target.dimension.spawnParticle("minecraft:mobflame_single", this.target.location);

        for (const entity of this.entities) entity.setOnFire(5);
    }

    warden(destroying = null) {
        if (destroying) {
            const target = this.player.dimension.getEntities().find(t => this.targetData.get("destroying")?.id === t.id);
            if (!target) return;

            if (target.typeId === "minecraft:player") {
                target.addEffect("invisibility", 100, { showParticles: false });
                target.kill();
                return;
            }

            clearEntityCarrier(target);
            clearEntityRide(target);
            target.remove();
            return;
        }

        if (this.targetData.has("destroying")) {
            for (const entity of this.player.dimension.getEntities())
                entity.teleport(entity.location);
            return;
        }

        const doomed = this.entities[0];
        if (!doomed) return;

        doomed.dimension.spawnParticle("minecraft:sonic_explosion", { x: doomed.location.x, y: doomed.location.y + 0.50, z: doomed.location.z });
        this.targetData.set("destroying", { id: doomed.id });

    }

    potato(destroying = null) {
        if (destroying) {
            const distance = 1;

            this.target.runCommand(
                `fill 
            ${this.target.location.x + distance} ${this.target.location.y + distance} ${this.target.location.z + distance} 
            ${this.target.location.x - distance} ${this.target.location.y - distance} ${this.target.location.z - distance} 
            air destroy`
            );
            return;
        }

        this.target.dimension.spawnParticle("minecraft:falling_dust_sand_particle", this.target.location);
    }

    phantom() {
        if (abilityData.get(this.player.id)?.abilityPage !== 8 || this.target.typeId === "carry_throw:block" || this.target.typeId === "minecraft:player") return;
        const random = Math.floor(Math.random() * entityProperties.length);
        const typeId = entityProperties[random].typeId;

        if (typeId === "minecraft:player" || typeId === this.target.typeId) {
            this.phantom();
            return;
        }

        const spawnEntity = this.player.dimension.spawnEntity(typeId, this.player.location);
        const entityHealth = spawnEntity.getComponent(EntityComponentTypes.Health)?.currentValue.toFixed(1);
        carryEntityData.set(this.player.id, { id: spawnEntity.id, typeId: spawnEntity.typeId, health: entityHealth });

        this.target.remove();
    }
}

export function abilityBar(player, e) {
    if (!player.isSneaking) return;

    e.cancel = true;

    const ab = abilityData.get(player.id) ?? {};
    const maxAbility = 8;

    ab.abilityPage = (ab?.abilityPage ?? -1) + 1;
    abilityData.set(player.id, ab);
    let selectedAbility;
    let color;

    system.run(() => {
        switch (ab?.abilityPage) {
            default: selectedAbility = "Normal"; break;
            case 0: selectedAbility = "Ghast"; break;
            case 1: selectedAbility = "Breeze"; break;
            case 2: selectedAbility = "Enderman"; color = "§d"; break;
            case 3: selectedAbility = "Creeper"; color = "§2"; break;
            case 4: selectedAbility = "Snow Golem"; break;
            case 5: selectedAbility = "Blaze"; color = "§6"; break;
            case 6: selectedAbility = "Warden"; color = "§b"; break;
            case 7: selectedAbility = "Potato"; color = "§g"; break;
            case 8: selectedAbility = "Phantom"; color = "§a"; break;
        }

        const property = selectedAbility.replaceAll(" ", "").toLowerCase();

        property === "normal" ? player.sendMessage(">> Normal") :
            ab[property] ?
                player.sendMessage(
                    {
                        rawtext: [
                            { text: ">> " },
                            { text: color ?? "" },
                            { text: selectedAbility }]
                    }) :
                player.sendMessage(
                    {
                        rawtext: [
                            { text: ">> " },
                            { text: color ?? "" },
                            { text: selectedAbility },
                            { text: " §r--> §c" },
                            { translate: texts.howToUnlockAbilities[property] }]
                    });
    });

    if (ab?.abilityPage > maxAbility) ab.abilityPage = undefined;
}