"""Turn the trained network into the ONNX file the site can run."""
from pathlib import Path

import numpy as np
import onnx
import onnxruntime
import torch

from .data import HEIGHT, WIDTH

MOST = 100  # boxes per picture


class Rows(torch.nn.Module):
    """Answers in rows of [left, top, right, bottom, score, kind] in pixels, surest first.
    The site already reads YOLOv10 in this layout."""

    def __init__(self, network: torch.nn.Module):
        super().__init__()
        self.network = network

    def forward(self, pixels: torch.Tensor) -> torch.Tensor:
        out = self.network(pixel_values=pixels)
        score, kind = out.logits.sigmoid().max(-1)
        score, at = score.topk(MOST)
        box = out.pred_boxes.gather(1, at[..., None].expand(-1, -1, 4))
        centre, half = box[..., :2], box[..., 2:] / 2
        corners = torch.cat([centre - half, centre + half], -1) * box.new_tensor([WIDTH, HEIGHT, WIDTH, HEIGHT])
        return torch.cat([corners, score[..., None], kind.gather(1, at)[..., None].to(corners.dtype)], -1)


def export(network: torch.nn.Module, path: Path, sample: torch.Tensor) -> None:
    rows = Rows(network.cpu()).eval()
    sample = sample.cpu()
    raw = path.with_suffix(".raw")
    # The older exporter (dynamo=False): the new one does not know an operation D-FINE uses.
    torch.onnx.export(rows, (sample,), str(raw), input_names=["pixels"], output_names=["rows"], opset_version=18, dynamo=False)
    # Work out everything that never changes now. Some of it uses 64-bit numbers, which the
    # browser's runtime cannot calculate with, and what is left is a third of the steps.
    options = onnxruntime.SessionOptions()
    options.graph_optimization_level = onnxruntime.GraphOptimizationLevel.ORT_ENABLE_BASIC
    options.optimized_model_filepath = str(path)
    onnxruntime.InferenceSession(str(raw), options, providers=["CPUExecutionProvider"])
    raw.unlink()
    onnx.checker.check_model(str(path))
    # The file must give the same answer as the network it came from.
    with torch.no_grad():
        want = rows(sample).numpy()
    got = onnxruntime.InferenceSession(str(path), providers=["CPUExecutionProvider"]).run(None, {"pixels": sample.numpy()})[0]
    # Compare the surest boxes. Among near ties further down, the order may swap.
    if not np.allclose(want[0, :5], got[0, :5], atol=0.5):
        raise RuntimeError("The exported file answers differently from the trained network.")
