import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const read = path => readFileSync(path, "utf8").trim();
const modules = ["machine", "cube-state", "look", "broadcast", "drag", "orbit", "twister", "lifecycle", "lineup", "cube-machine", "options", "shaders", "stage", "screen-cube"];
const three = new Set();
const bodies = modules.map(name => {
  let code = read("src/" + name + ".ts")
    .replace(/^import \{([^}]+)\} from "three";/gm, (_, names) => {
      for (const item of names.split(",")) if (item.trim()) three.add(item.trim());
      return "";
    })
    .replace(/^(?:import|import type|export type) \{[^}]+\} from "\.[^"]+";/gm, "")
    .replace(/^export /gm, "");
  code = code.replace(/\bResult\b/g, name[0].toUpperCase() + name.slice(1) + "Result");
  if (name === "machine") code = code.replaceAll("Event", "MachineEvent");
  if (name === "orbit") code = code.replace(/\bturn(?= =|\.set)/g, "orbitTurn");
  if (name === "drag") code = code.replace(/\bturn(?= =|\()/g, "dragTurn");
  return "// " + name + "\n" + code.trim();
});
const wrapper = read("src/ScreenCube.tsx").replace(/^import .* from "\.\/screen-cube";/m, 'import { ' + [...three].sort().join(", ") + ' } from "three";');
mkdirSync("dist", { recursive: true });
writeFileSync("dist/ScreenCube.tsx", [wrapper, ...bodies, "/*\n" + read("LICENSE") + "\n*/\n"].join("\n\n"));
