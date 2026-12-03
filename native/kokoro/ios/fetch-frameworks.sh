#!/bin/bash
# Downloads the Kokoro engine (sherpa-onnx v1.13.8) and onnxruntime 1.28.2 for iPhone.
# Run before `npx cap sync ios`. The files are not kept in git (about 50 MB).
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p Frameworks && cd Frameworks
# CocoaPods names the framework after the folder, and the library inside is SherpaOnnxC
if [ ! -d SherpaOnnxC.xcframework ]; then
  curl -sSL -o s.zip https://github.com/k2-fsa/sherpa-onnx/releases/download/xcframework/sherpa-onnx-v1.13.8-ios-static.xcframework.zip
  echo "6b8e769cb153343270fdccbe92e3b3db0d1c421d67fa0989ab01fdf5b2fcf2de  s.zip" | shasum -a 256 -c -
  unzip -q s.zip && rm s.zip && mv sherpa-onnx.xcframework SherpaOnnxC.xcframework
fi
if [ ! -d onnxruntime.xcframework ]; then
  curl -sSL -o o.zip https://github.com/csukuangfj/onnxruntime-libs/releases/download/v1.28.2/onnxruntime-ios-static-xcframework-1.28.2.xcframework.zip
  unzip -q o.zip && rm o.zip
fi
ls
