import torch

from detector.data import GREY, batch, load, unpack


def test_reads_the_exporters_tar(pictures):
    p = load(unpack(pictures), "train")
    assert p.pixels.shape == (4, 3, 384, 640) and p.top == 12
    assert (p.pixels[:, :, :12] == GREY).all() and (p.pixels[:, :, -12:] == GREY).all()
    # The unclear one is left out, and the grey rows are counted in.
    assert p.kinds[0].tolist() == [1]
    assert torch.allclose(p.boxes[0], torch.tensor([[180 / 640, 192 / 384, 160 / 640, 180 / 384]]))


def test_boxes_follow_a_mirrored_picture(pictures):
    p, cpu = load(unpack(pictures), "train"), torch.device("cpu")
    mirrored = 0
    for seed in range(8):
        x, labels = batch(p, [0], cpu, vary=torch.Generator().manual_seed(seed))
        centre = labels[0]["boxes"][0, 0].item()
        mirrored += centre > 0.5
        red = (x[0, 0] - x[0, 1])[192]
        left = (red > 0.3).nonzero()[0].item()
        assert abs(left - (centre - 0.125) * 640) < 3
        assert 0 <= x.min() and x.max() <= 1
    assert 0 < mirrored < 8
    assert p.boxes[0][0, 0].item() == 180 / 640  # the stored boxes stay as they were
