export const prompt = "~% ";
export const ready = "SERVERLAB_READY";
export const failed = "SERVERLAB_START_FAILED";
const allowedScenarios = new Set(["wrong-upstream", "inventory-down", "disk-full", "stock-permissions"]);
function requireScenario(scenario) {
  if(!allowedScenarios.has(scenario)) throw new Error("Unknown lab scenario");
}
function bootCommand(scenario) {
  requireScenario(scenario);
  return `if [ -r /mnt/start.sh ]; then exec /bin/sh /mnt/start.sh ${scenario}; else printf '\\nSERVERLAB_START_FAILED\\n'; fi\n`;
}

export function repairCheckCommand(scenario) {
  requireScenario(scenario);
  return `SERVERLAB_SCENARIO=${scenario} /root/serverlab/labctl check\n`;
}

export function emulatorOptions(assets) {
  const src = stem => ({url: assets + stem});
  return {
    wasm_path: assets + "v86.wasm",
    bios: src("seabios.bin"),
    vga_bios: src("vgabios.bin"),
    bzimage: src("linux.bin"),
    filesystem: {},
    memory_size: 128 * 1024 * 1024,
    vga_memory_size: 2 * 1024 * 1024,
    cmdline: "tsc=reliable random.trust_cpu=on",
    autostart: false,
    disable_keyboard: true,
    disable_mouse: true,
    // No network relay: the guest can use its own loopback, but has no external Internet.
  };
}

export function wireBoot(vm, programs, receive, notify, scenario="wrong-upstream") {
  const command=bootCommand(scenario);
  let tail = "", injected = false, live = false, disposed = false;
  vm.add_listener("serial0-output-byte", (value) => {
    if (disposed) return;
    const ch = String.fromCharCode(value);
    if (live || injected) receive(ch);
    if (ch === "\r") return;
    tail = (tail + ch).slice(-1024);
    if (!injected && tail.endsWith(prompt)) {
      injected = true;
      vm.serial0_send(command);
    }
    if (!live && tail.endsWith("\n" + failed)) {
      notify("fail");
    } else if (!live && tail.endsWith("\n" + ready)) {
      live = true;
      notify("ready");
    }
  });
  vm.add_listener("emulator-ready", async () => {
    if (disposed) return;
    try {
      await vm.create_file("/labctl", new Uint8Array(programs.labctl));
      await vm.create_file("/start.sh", new Uint8Array(programs.start));
      if (!disposed) vm.run();
    } catch {
      if (!disposed) notify("fail");
    }
  });
  return () => { disposed = true; };
}
