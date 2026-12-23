# Build on the target OS with: python -m PyInstaller Outline.spec
import sys

app = Analysis(["desktop_main.pyw"], datas=[("fonts", "fonts")], excludes=["textual", "rich"])
pyz = PYZ(app.pure)
exe = EXE(pyz, app.scripts, [], exclude_binaries=True, name="Outline", console=False)
dist = COLLECT(exe, app.binaries, app.datas, name="Outline")
if sys.platform == "darwin":
    bundle = BUNDLE(dist, name="Outline.app", bundle_identifier="org.gauntlet.groundfloor",
                    info_plist={"LSUIElement": True})
