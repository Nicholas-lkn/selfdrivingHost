import json
import tarfile

import pytest
from PIL import Image, ImageDraw


@pytest.fixture
def pictures(tmp_path):
    """A tiny set in the exporter's format: one red box per picture, packed as a .tar."""
    folder = tmp_path / "mini"
    for name, count in (("train", 4), ("val", 2)):
        (folder / name).mkdir(parents=True)
        coco = {"images": [], "annotations": [], "categories": [{"id": 0, "name": "person"}, {"id": 1, "name": "barrier"}]}
        for i in range(count):
            picture = Image.new("RGB", (640, 360), "grey")
            left = 100 + 50 * i
            ImageDraw.Draw(picture).rectangle([left, 90, left + 159, 269], fill="red")
            picture.save(folder / name / f"{i}.jpg")
            coco["images"].append({"id": i, "file_name": f"{i}.jpg", "width": 640, "height": 360})
            coco["annotations"] += [
                {"id": 10 * i + 1, "image_id": i, "category_id": 1, "bbox": [left, 90, 160, 180], "area": 28800, "iscrowd": 0},
                {"id": 10 * i + 2, "image_id": i, "category_id": 0, "bbox": [5, 5, 3, 3], "area": 9, "iscrowd": 1},
            ]
        (folder / f"{name}.json").write_text(json.dumps(coco))
    with tarfile.open(tmp_path / "mini.tar", "w") as tar:
        tar.add(folder, "mini")
    return tmp_path / "mini.tar"
