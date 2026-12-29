# Licences and credits

The code and the end-to-end network in this repository are under the
[GNU AGPL, version 3](../../LICENSE). YOLOv10 nano is under that licence and its file is part of
the site, so the whole site follows it. If you put a changed version of this site online, its
visitors must be able to get your source code.

These files were made by others and keep their own licences:

| File | Made by | Licence |
| --- | --- | --- |
| `public/models/yolov10n.onnx` | [YOLOv10](https://github.com/THU-MIG/yolov10), Tsinghua University, built on [Ultralytics](https://github.com/ultralytics/ultralytics). Trained on COCO. | AGPL-3.0 |
| `public/models/twinlitenet.onnx` | [TwinLiteNet](https://github.com/chequanghuy/TwinLiteNet), Chế Quang Huy. Converted to ONNX for this site. | [MIT](TwinLiteNet.txt) |
| `public/python/numpy-*.whl` | [NumPy](https://numpy.org), built by [Pyodide](https://github.com/pyodide/pyodide) | BSD-3-Clause, with others listed inside the file |
| `public/python/opencv_python-*.whl` | [OpenCV](https://opencv.org) and [opencv-python](https://github.com/opencv/opencv-python), built by Pyodide | Apache-2.0 and MIT, with others listed inside the file |

The site is built with three.js, Preact, CodeMirror and ONNX Runtime Web (all MIT) and Pyodide
(MPL-2.0). `npm install` fetches them, and each package carries its own licence. The Overpass
typeface loads from Google Fonts under the SIL Open Font License.
