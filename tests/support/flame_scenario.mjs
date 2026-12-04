// Shared setup for the flame/ignite glue tests: the real fuel_weapons.js registration path on the mock server.
import { register } from "node:module";
import { makeWorld, makePlayer, Stack } from "./flame_mock.mjs";
register(new URL("../../../../.claude/skills/bedrock-scripting/scripts/mock_loader.mjs", import.meta.url));
const server = await import("@minecraft/server");
export const mock = server.__mock;
const flame = await import("../../overkill_weapons_bp/scripts/flame_weapon.js");
const sawModule = await import("../../overkill_weapons_bp/scripts/saw_weapon.js");
export { Stack };

// The mock server has no MolangVariableMap: record what the weapons pass (world.log.particleVars).
class FakeMolangMap {
  v = {};
  setVector3(name, value) { this.v[name] = { x: value.x, y: value.y, z: value.z }; }
  setFloat(name, value) { this.v[name] = value; }
}
flame.hooks.newMolangMap = () => new FakeMolangMap();
sawModule.hooks.newMolangMap = () => new FakeMolangMap();

let runNo = 0;
export const errors = [];
console.error = (...args) => errors.push(args.join(" "));

// `settings` = world.getPackSettings(), `rules` = world.gameRules, `difficulty` = world.getDifficulty().
export async function scenario({ settings = {}, rules = { doFireTick: true, pvp: true }, difficulty = "Normal", random = () => 0, weapon = "okw:flamethrower", gameMode } = {}) {
  mock.reset();
  errors.length = 0;
  server.world.getPackSettings = () => settings;
  server.world.gameRules = rules;
  server.world.getDifficulty = () => difficulty;
  flame.hooks.random = random;
  await import(`../../overkill_weapons_bp/scripts/fuel_weapons.js?run=${++runNo}`);
  mock.fire("startup", { itemComponentRegistry: { registerCustomComponent: () => {} } }, "sysbefore");
  const world = makeWorld();
  const player = makePlayer(world);
  player.slots[0] = new Stack(weapon, 1, 0, weapon === "okw:chainsaw" ? 1200 : 600);
  if (gameMode) player.gameMode = gameMode;
  return { world, player, rules, settings };
}
export const startUse = (player) => mock.fire("itemStartUse", { source: player, itemStack: player.slots[player.selectedSlotIndex], useDuration: 72000 });
export const stopUse = (player) => mock.fire("itemStopUse", { source: player, itemStack: player.slots[player.selectedSlotIndex], useDuration: 1 });
export const rain = (on, dimension = "minecraft:overworld") => mock.fire("weatherChange", { dimension, newWeather: on ? "Rain" : "Clear", previousWeather: on ? "Clear" : "Rain" });
// First pulse of a fresh session: held 5 + phase. Run the 5 ticks after the start; phase 0 on the first session of a scenario.
export const firstPulse = (ticks = 5) => mock.advance(ticks);
