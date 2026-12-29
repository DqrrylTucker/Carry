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

export let addonSettings = {
    carryBlock: true,
    carryEntities: true,
    allowAbilities: true,
    ridePlayers: true,
    rideMobs: true,
    showCarriedEntityHealth: true,
    maxCarryPower: 5
};

export function addonSettingsForm() {
    const player = world.getAllPlayers().find(p => p.hasTag("open_carrythrow_settings"));

    if (!player) return;
    player.removeTag("open_carrythrow_settings");

    const form = new ModalFormData();

    form.title({ translate: "carrythrow.settings.title" });
    form.toggle({ translate: "carrythrow.settings.carryEntities" }, { defaultValue: addonSettings.carryEntities });
    form.toggle({ translate: "carrythrow.settings.carryBlocks" }, { defaultValue: addonSettings.carryBlock });
    form.toggle({ translate: "carrythrow.settings.ridePlayers" }, { defaultValue: addonSettings.ridePlayers });
    form.toggle({ translate: "carrythrow.settings.rideMobs" }, { defaultValue: addonSettings.rideMobs });
    form.toggle({ translate: "carrythrow.settings.allowAbilities" }, { defaultValue: addonSettings.allowAbilities });
    form.toggle("Show Carried Entity Health", { defaultValue: addonSettings.showCarriedEntityHealth });
    form.slider("Max Carry Power", 0, 10, { defaultValue: addonSettings.maxCarryPower });
    form.submitButton({ translate: "carrythrow.settings.submitButton" });

    form.show(player).then(response => {
        if (response.canceled) return;

        addonSettings.carryBlock = response.formValues[0];
        addonSettings.carryEntities = response.formValues[1];
        addonSettings.ridePlayers = response.formValues[2];
        addonSettings.rideMobs = response.formValues[3];
        addonSettings.allowAbilities = response.formValues[4];
        addonSettings.showCarriedEntityHealth = response.formValues[5];
        addonSettings.maxCarryPower = response.formValues[6];

        world.setDynamicProperty("addonSettings", JSON.stringify(addonSettings));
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

        const addonSettingsData = world.getDynamicProperty("addonSettings");
        if (addonSettingsData) addonSettings = JSON.parse(addonSettingsData);
    }

    const ab = abilityData.get(Player.id) ?? {};

    for (const ability of abilities.filter(a => Player.getDynamicProperty(a))) ab[ability] = true;
    abilityData.set(Player.id, ab);
}