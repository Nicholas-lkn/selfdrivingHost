import json

import onnx
import onnxruntime
import pytest
import torch

from detector import train
from detector.data import batch, load, unpack
from detector.score import score


def events(capsys):
    return [json.loads(line) for line in capsys.readouterr().out.splitlines() if line.startswith("{")]


def test_a_stopped_run_carries_on_and_finishes(pictures, tmp_path, capsys, monkeypatch):
    out = tmp_path / "run"
    command = ["--data", str(pictures), "--out", str(out), "--rounds", "2", "--batch", "2"]
    with monkeypatch.context() as m:
        m.setattr(train, "score", stop_at(2))
        with pytest.raises(KeyboardInterrupt):
            train.main(command)
    assert not (out / "report.json").exists()

    train.main(command)
    seen = events(capsys)
    assert [e["round"] for e in seen if e["event"] == "resumed"] == [1]
    report = json.loads((out / "report.json").read_text())
    assert [h["round"] for h in report["history"]] == [1, 2]
    assert report["result"]["kinds"]["barrier"]["there"] == 2 and report["result"]["kinds"]["person"]["there"] == 0

    session = onnxruntime.InferenceSession(str(out / "street.onnx"))
    assert session.get_inputs()[0].shape == [1, 3, 384, 640] and session.get_outputs()[0].shape == [1, 100, 6]
    # The browser's runtime has no 64-bit floating point and none of these extra operations.
    graph = onnx.load(str(out / "street.onnx")).graph
    assert not any(t.data_type == onnx.TensorProto.DOUBLE for t in graph.initializer)
    assert not any(a.name == "to" and a.i == onnx.TensorProto.DOUBLE for n in graph.node for a in n.attribute)
    assert {n.domain for n in graph.node} <= {"", "ai.onnx"}

    train.main(command)
    assert events(capsys)[-1]["event"] == "already finished"
    with pytest.raises(SystemExit, match="other settings"):
        (out / "report.json").unlink()
        train.main([*command, "--rate", "0.1"])


def stop_at(call):
    count = 0

    def fake(*a):
        nonlocal count
        count += 1
        if count == call:
            raise KeyboardInterrupt
        return score(*a)

    return fake


class Perfect(torch.nn.Module):
    """Answers with the true boxes, plus one invented barrier when asked."""

    def __init__(self, pictures, extra=False):
        super().__init__()
        self.pictures, self.extra, self.at = pictures, extra, 0

    def forward(self, pixel_values):
        n = len(pixel_values)
        logits, boxes = torch.full((n, 300, 2), -9.0), torch.full((n, 300, 4), 0.01)
        for i in range(n):
            logits[i, 0, 1], boxes[i, 0] = 9.0, self.pictures.boxes[self.at + i][0]
            if self.extra:
                logits[i, 1, 1], boxes[i, 1] = 5.0, torch.tensor([0.9, 0.9, 0.05, 0.05])
        self.at += n
        return type("Out", (), {"logits": logits, "pred_boxes": boxes})


def test_scores_a_perfect_and_an_inventive_detector(pictures):
    val = load(unpack(pictures), "val")
    result = score(Perfect(val), val, torch.device("cpu"), 2)
    assert result["average_precision"] == 1.0
    assert result["kinds"]["barrier"] == {"average_precision": 1.0, "there": 2, "found": 2, "invented": 0}
    assert score(Perfect(val, extra=True), val, torch.device("cpu"), 2)["kinds"]["barrier"]["invented"] == 2


def test_batch_keeps_pictures_unchanged_when_scoring(pictures):
    val = load(unpack(pictures), "val")
    assert torch.equal(batch(val, [0], torch.device("cpu"))[0][0], val.pixels[0].float() / 255)
