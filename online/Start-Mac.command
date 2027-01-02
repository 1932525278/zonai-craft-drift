#!/bin/zsh
cd -- "${0:A:h}"
NODE="$(command -v node)"
if [[ ! -x "$NODE" ]]; then NODE="/Applications/ChatGPT.app/Contents/Resources/node"; fi
if [[ ! -x "$NODE" ]]; then NODE="/Applications/ChatGPT.app/Contents/Resources/cua_node/bin/node"; fi
if [[ ! -x "$NODE" ]]; then echo "需要 Node.js 22 或更新版本";exit 1;fi
"$NODE" mac.cjs
