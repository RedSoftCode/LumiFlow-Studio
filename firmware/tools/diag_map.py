import atexit
import os
import re

Import("env")


def _dump_map_on_failure():
    build_dir = env.subst("$BUILD_DIR")
    elf = os.path.join(build_dir, "firmware.elf")
    mpath = os.path.join(build_dir, "firmware.map")
    if os.path.exists(elf) or not os.path.exists(mpath):
        return
    txt = open(mpath, errors="ignore").read()
    print("\n=== LINK MAP DIAGNOSTIC (lamp_s2mini) ===")
    for sec in (".iram0.vectors", ".iram0.text", ".dram0.data", ".dram0.bss", ".noinit"):
        m = re.search(rf"^{re.escape(sec)}\s+0x[0-9a-f]+\s+(0x[0-9a-f]+)", txt, re.M)
        if m:
            print(f"  {sec:16s} {int(m.group(1), 16):8d} bytes")
    objs = {}
    in_bss = False
    for line in txt.splitlines():
        if line.startswith(".dram0.bss"):
            in_bss = True
            continue
        if in_bss and line and not line[0].isspace():
            in_bss = False
        if in_bss:
            m = re.search(r"0x[0-9a-f]+\s+(0x[0-9a-f]+)\s+(.+)$", line)
            if m:
                sz = int(m.group(1), 16)
                obj = m.group(2).strip().split("/")[-1]
                objs[obj] = objs.get(obj, 0) + sz
    print("--- Top 25 .dram0.bss objects ---")
    for k, v in sorted(objs.items(), key=lambda kv: -kv[1])[:25]:
        print(f"  {v:8d}  {k}")


atexit.register(_dump_map_on_failure)
