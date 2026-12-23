#!/bin/bash
set -eu
cd "$(dirname "$0")"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
swiftc DepthMath.swift Tests/main.swift -o "$tmp/check"
"$tmp/check"
xcodebuild -project BVDepth.xcodeproj -target BVDepth -sdk iphoneos -configuration Debug CODE_SIGNING_ALLOWED=NO SYMROOT="$tmp/build" OBJROOT="$tmp/obj" build
