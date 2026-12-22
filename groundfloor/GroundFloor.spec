# Build on the target OS with: python -m PyInstaller GroundFloor.spec
import sys

app = Analysis(["desktop_main.pyw"], datas=[("fonts", "fonts")], excludes=["textual", "rich"])
pyz = PYZ(app.pure)
exe = EXE(pyz, app.scripts, [], exclude_binaries=True, name="Ground Floor", console=False)
dist = COLLECT(exe, app.binaries, app.datas, name="Ground Floor")
if sys.platform == "darwin":
    bundle = BUNDLE(dist, name="Ground Floor.app", bundle_identifier="org.gauntlet.groundfloor",
                    info_plist={"LSUIElement": True})
