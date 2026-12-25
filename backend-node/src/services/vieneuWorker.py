"""Chạy trong môi trường Python của VieNeu: đọc một đoạn lời ra <out>/0.wav."""
import json
import sys
from pathlib import Path

import soundfile
from vieneu.v3turbo import V3TurboVieNeuTTS

job = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
model = Path(job["model"])
tts = V3TurboVieNeuTTS(backbone_repo=str(model), onnx_dir=str(model / "onnx_update"))
audio = tts.infer(job["text"], voice=job["voice"])
if not len(audio):
    sys.exit("Không đọc được lời: " + job["text"][:100])
soundfile.write(Path(job["out"]) / "0.wav", audio, tts.sample_rate, subtype="PCM_16")
