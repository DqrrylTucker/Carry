/**
 * @license MIT
 * Copyright (c) 2026 DarrylTucker
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { world, system } from "@minecraft/server";
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";
import { abilityData } from "../player/ability";
import { abilities } from "./db";
import { riderData } from "../entity/ride";

export let addonPermissions = {
    carryBlock: true,
    carryEntities: true,
    ability: true,
    ridePlayers: true,
    rideMobs: true
};

export function addonPermissionSettings() {
    const player = world.getAllPlayers().find(p => p.hasTag("open_carrythrow_settings"));

    if (!player) return;
    player.removeTag("open_carrythrow_settings");

    const form = new ModalFormData();

    form.title({ translate: "carrythrow.settings.title" });
    form.toggle({ translate: "carrythrow.settings.carryEntities" }, { defaultValue: addonPermissions.carryEntities });
    form.toggle({ translate: "carrythrow.settings.carryBlocks" }, { defaultValue: addonPermissions.carryBlock });
    form.toggle({ translate: "carrythrow.settings.ridePlayers" }, { defaultValue: addonPermissions.ridePlayers });
    form.toggle({ translate: "carrythrow.settings.rideMobs" }, { defaultValue: addonPermissions.rideMobs });
    form.toggle({ translate: "carrythrow.settings.allowAbility" }, { defaultValue: addonPermissions.ability });
    form.submitButton({ translate: "carrythrow.settings.submitButton" })

    form.show(player).then(response => {
        if (response.canceled) return;

        const [carryEntities, carryBlock, ability, ridePlayers, rideMobs] = response.formValues;

        addonPermissions.carryBlock = carryBlock ? true : false;
        addonPermissions.carryEntities = carryEntities ? true : false;
        addonPermissions.ability = ability ? true : false;
        addonPermissions.ridePlayers = ridePlayers ? true : false;
        addonPermissions.rideMobs = rideMobs ? true : false;

        world.setDynamicProperty("addonPermissions", JSON.stringify(addonPermissions));
    });
}

export function addonTutorial(player) {
    system.runTimeout(() => {
        if (player.getDynamicProperty("ver1")) return;

        const versions = ["dontShow_again", "ver0"];
        for (const ver of versions) player.setDynamicProperty(ver, undefined);

        const form = new ActionFormData();

        form.title({ rawtext: [{ text: "§l§a" }, { translate: "tutorial.form.title" }] });
        form.body({ rawtext: [{ text: "§l" }, { translate: "tutorial.form.body" }] });
        form.label({ rawtext: [{ translate: "tutorial.form.label" }] });
        form.button({ rawtext: [{ text: "§e" }, { translate: "tutorial.form.button" }] });

        form.show(player).then(reponse => {
            if (reponse.canceled) return;

            if (reponse.selection === 0) player.setDynamicProperty("ver1", true);
        });
    }, 100);
}

export function DiskToRAM({ Player, WorldLoadEvent }) {
    if (WorldLoadEvent) {
        const carrier = world.getAllPlayers().find(p => Player.getDynamicProperty("rode") === p.id);
        if (carrier) riderData.set(Player.id, { id: carrier.id, level: 1 });

        const addonPermissionsData = world.getDynamicProperty("addonPermissions");
        if (addonPermissionsData) addonPermissions = JSON.parse(addonPermissionsData);
    }

    const ab = abilityData.get(Player.id) ?? {};

    for (const ability of abilities.filter(a => Player.getDynamicProperty(a))) ab[ability] = true;
    abilityData.set(Player.id, ab);
}