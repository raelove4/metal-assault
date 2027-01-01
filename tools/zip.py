"""Deterministic relative paths and metadata. Input is a private staging tree."""
from pathlib import Path
from zipfile import ZipFile,ZipInfo,ZIP_DEFLATED
from sys import argv
root=Path(argv[1])
with ZipFile(argv[2],'w') as out:
    for f in sorted(root.rglob('*'),key=lambda p:p.relative_to(root).as_posix()):
        if f.is_symlink(): raise ValueError(f)
        if f.is_file():
            info=ZipInfo(f.relative_to(root).as_posix(), (2000,1,1,0,0,0))
            info.create_system=3
            info.external_attr=0o100644 << 16
            out.writestr(info,f.read_bytes(),ZIP_DEFLATED,9)
with ZipFile(argv[2]) as result:
    for name in result.namelist():
        if result.read(name)!=(root/name).read_bytes(): raise ValueError(name)
