/**
 * @license MIT
 * Copyright (c) 2026 DarrylTucker
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { world, system, EntityComponentTypes } from "@minecraft/server";
import { excludeEntities } from "../utils/db";

export const riderData = new Map();
export const carrierData = new Map();

export function entityRiding() {
    if (riderData.size === 0) return;

    for (const [riderId, carrierId] of riderData) {
        const rider = world.getEntity(riderId);
        const carrier = world.getEntity(carrierId.id);

        if (!carrier || !rider) continue;

        if (!carrier.dimension.id === rider.dimension.id ||
            (carrier.typeId === "minecraft:player" && carrier.isSneaking && carrier.isJumping) ||
            (rider.typeId === "minecraft:player" && rider.isSneaking || rider.isJumping)
        ) {
            clearEntityRide(rider);
            continue;
        }

        const headPos = carrier.getHeadLocation();
        const viewDir = carrier.getViewDirection();

        const targetFacingLocation = {
            x: headPos.x + viewDir.x * 5,
            y: headPos.y + viewDir.y * 5,
            z: headPos.z + viewDir.z * 5
        }; // Binen her canlı taşıyıcının baktığı yöne baksın

        const carrierLoc = {
            x: carrier.location.x,
            y: carrier.location.y + riderData.get(rider.id)?.level,
            z: carrier.location.z
        };

        rider.teleport(carrierLoc, { facingLocation: targetFacingLocation });
    }
}

export function addEntityRide({ Player, Target, StartRun, EndRun }) {
    if (Target.typeId === "minecraft:player") {
        if (Player.isSneaking || riderData.has(Target.id) || riderData.get(Player.id)?.id === Target.id) return;

        // Bir oyuncu bir oyuncuyla etkileşime geçtiğinde hem Map'e kaydet hem de dinamik özelliği kaydet
        riderData.set(Player.id, { id: Target.id, level: 1 });
        Player.setDynamicProperty("rode", Target.id); 

        system.run(() => {
            Player.onScreenDisplay.setActionBar({ rawtext: [{ translate: "rode.player" }] });
            Target.onScreenDisplay.setActionBar({ rawtext: [{ translate: "carried.player" }] });
            Player.playAnimation("animation.player.riding.legs", { blendOutTime: 0, stopExpression: "0", controller: "player_sit" });
        });
        return;
    }
    // ----------------------------------------------------------------

    if (!Target || !Target.isValid) return;

    // Eğer Target bir şeye biniyorsa geri döndür çünkü çakışma sonucu uçabiliyor
    if (Target.getComponent(EntityComponentTypes.Riding) || excludeEntities.includes(Target.typeId)) { 
        if (StartRun && EndRun) {
            system.clearRun(StartRun);
            system.clearRun(EndRun);
        }
        return;
    }

    const carrier = Target.dimension.getEntities({
        location: Target.location,
        maxDistance: 1.75,
        excludeTypes: excludeEntities
    }).find(c => c.id !== Target.id && !riderData.has(c.id));

    if (!carrier || carrierData.has(Target.id)) return;
    const data = carrierData.get(carrier.id) ?? {};

    data.carriedLevel = (data.carriedLevel ?? 0) + 1;
    carrierData.set(carrier.id, data);

    for (const rider of Target.dimension.getEntities().filter(r => riderData.get(r.id)?.id === carrier.id))
        riderData.get(rider.id).level++; // Yeni bir mob bineceği için bütün binen mob'ları bir tık yukarı kaydır

    riderData.set(Target.id, { id: carrier.id, level: 1 }); // Target'a ekleme yap

    if (!StartRun || !EndRun) return; 
    // Gerek kalmadığı için temizle
    system.clearRun(StartRun); 
    system.clearRun(EndRun);
}

export function clearEntityRide(entity) {
    if (entity.typeId === "minecraft:player") {
        system.run(() => {
            if (entity && entity.isValid) // system gecikmeli çalıştığı için hata almamak için nesneyi ve nesnenin geçerli olup olmadığını kontrol etme
                entity.playAnimation("animation.player.bob.stationary", { blendOutTime: 0.1, controller: "player_sit" });
        });

        const rodePlayer = world.getAllPlayers().find(r => r.id !== entity.id && riderData.get(r.id)?.id === entity.id);
        if (rodePlayer) { // Eğer taşıyıcı bu fonksiyona girerse binicinin verilerini temizle
            console.warn(rodePlayer.name);
            system.run(() => rodePlayer.playAnimation("animation.player.bob.stationary", { blendOutTime: 0.1, controller: "player_sit" }));
            riderData.delete(rodePlayer.id);
            rodePlayer.setDynamicProperty("rode", undefined);
            return;
        }

        riderData.delete(entity.id);
        entity.setDynamicProperty("rode", undefined);
        return;
    }
    // ----------------------------------------------------------------
    if (!riderData.get(entity.id)?.id) return;

    const carrier = entity.dimension.getEntities().find(c => carrierData.has(c.id) && riderData.get(entity.id)?.id === c.id);
    if (!carrier) return;
    const data = carrierData.get(carrier.id) ?? {};
    const currentCarriedLevel = data.carriedLevel - 1; // 1 eksilt böylece doğru sıralama yapsın

    if (data.carriedLevel === riderData.get(entity.id).level) { 
        data.carriedLevel--; // Eğer üstten bir mob alınırsa sadece taşıyıcıdan eksilt sıra kaymasın
        riderData.delete(entity.id);

        // Eğer 1'den küçük ise artık taşıyıcı verisine gerek kalmadı
        if (data.carriedLevel < 1) carrierData.delete(carrier.id); 
        return;
    }

    for (const rider of carrier.dimension.getEntities().filter(r => riderData.get(r.id)?.id === carrier.id && entity.id !== r.id)) {
        data.carriedLevel--; // Taşıyıcıdan bir eksilt 
        riderData.get(rider.id).level = data.carriedLevel; // Taşıyıcıdan eksilttiğimiz veriyi binicilerin level'i ile eşitle böylece doğru sıralasın
    }
    data.carriedLevel = currentCarriedLevel; // For içinde Entity'i dahil etmediğimiz için eksiltiğimiz değeri eşitle
    riderData.delete(entity.id); 
}

export function clearEntityCarrier(entity) {
    if (!carrierData.has(entity.id)) return;
    carrierData.delete(entity.id);

    for (const rider of entity.dimension.getEntities().filter(r => riderData.get(r.id)?.id === entity.id))
        riderData.delete(rider.id); // Taşıyıcıya binen bütün binicilerin verilerini temizle
}