#!/bin/bash
# 두 번 누르면 강의 반응판을 켠다. 하는 일은 모두 files/server.mjs에 있다.
files="$(cd "$(dirname "$0")" && pwd)/files"

# 두 번 눌러 열면 터미널 설정이 빠질 수 있어 Node.js가 흔히 있는 곳을 더한다.
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:$HOME/.local/share/mise/shims:$HOME/.volta/bin:$HOME/.asdf/shims"

stop() {
  cat "$files/$1"
  read -r -p '엔터를 누르면 끝납니다. '
  exit 1
}

node -e 'process.exit(+process.versions.node.split(".")[0] >= 24 ? 0 : 1)' 2>/dev/null || stop no-node.txt
node "$files/server.mjs" || stop stopped.txt
