# 零号货场大厅封面

项目已包含可以直接部署的 `dist/depot.webp`。要修改建筑、色彩或镜头，可以编辑 `artwork/depot.py`，再从项目根目录用 Blender 4.3 运行下方命令。它会将新封面写入指定文件。

```sh
blender --background --factory-startup --python artwork/depot.py -- dist/depot.webp
```

建筑上的数字使用随附的 DejaVu Sans Bold 字体。字体授权见 `fonts/LICENSE-DejaVu.txt`。
