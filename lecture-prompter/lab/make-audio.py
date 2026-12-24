"""시험 음성 만들기: macOS say(유나) -> 16kHz s16le. 문장 경계 시각을 함께 적는다."""
import json, random, struct, subprocess, sys, tempfile, os
OUT = sys.argv[1]
SCRIPT = [
 "안녕하세요, 오늘은 데이터 분석의 기본 개념을 함께 살펴보겠습니다.",
 "데이터 분석은 크게 3개의 단계로 나눌 수 있습니다.",
 "첫 번째는 수집, 두 번째는 정리, 세 번째는 해석입니다.",
 "먼저 수집 단계에서는 어떤 질문에 답하고 싶은지 정해야 합니다.",
 "질문이 분명하지 않으면 아무리 많은 자료를 모아도 쓸모가 없습니다.",
 "예를 들어 2024년 매출이 15% 줄었다면 그 이유를 물어야 합니다.",
 "정리 단계에서는 빠진 값과 잘못된 값을 찾아냅니다.",
 "이때 Python과 Excel 같은 도구를 많이 사용합니다.",
 "실무에서는 전체 시간의 80%를 정리에 쓴다고 합니다.",
 "마지막 해석 단계에서는 결과를 그래프로 표현하고 의미를 설명합니다.",
 "그래프는 한 번에 하나의 메시지만 전달하는 것이 좋습니다.",
 "지금까지 배운 내용을 바탕으로 실습을 시작하겠습니다.",
]
A = lambda t: ("adlib", t)
P = lambda s: ("pause", s)
SC = {
 "clean": (180, list(range(12)), 0),
 "fast": (270, list(range(12)), 0),
 "noisy": (180, list(range(12)), 0.02),
 "adlib": (180, [0, 1, 2, A("아 그런데 여러분 점심은 맛있게 드셨나요? 오늘 날씨가 정말 춥네요."), P(6), 3, 4, 5, A("제가 예전에 다니던 회사에서도 비슷한 일이 있었어요. 그때 정말 고생했습니다."), 6, 7], 0),
 "skip": (180, [0, 1, 2, 3, 8, 9, 10, 11], 0),
 "back": (180, [0, 1, 2, 3, 4, 5, 6, P(2), 2, 3, 4], 0),
}
def say(text, rate):
    with tempfile.TemporaryDirectory() as d:
        a = os.path.join(d, "a.aiff"); 
        subprocess.run(["say", "-v", "Yuna", "-r", str(rate), "-o", a, text], check=True)
        raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", a, "-ac", "1", "-ar", "16000", "-f", "s16le", "-"], check=True, capture_output=True).stdout
    v = list(struct.unpack(f"<{len(raw)//2}h", raw))
    while v and abs(v[-1]) < 200: v.pop()
    i = 0
    while i < len(v) and abs(v[i]) < 200: i += 1
    return v[i:]
random.seed(1)
meta = {"script": SCRIPT, "scenarios": {}}
for name, (rate, items, noise) in SC.items():
    pcm = [0] * 8000; segs = []
    for it in items:
        if isinstance(it, tuple) and it[0] == "pause": pcm += [0] * int(16000 * it[1]); continue
        text, line = (it[1], None) if isinstance(it, tuple) else (SCRIPT[it], it)
        s = len(pcm) / 16000; pcm += say(text, rate); segs.append({"line": line, "text": text, "start": round(s, 2), "end": round(len(pcm) / 16000, 2)}); pcm += [0] * 6400
    pcm += [0] * 32000
    if noise: pcm = [max(-32768, min(32767, int(x + random.gauss(0, noise * 32768)))) for x in pcm]
    open(f"{OUT}/{name}.pcm", "wb").write(struct.pack(f"<{len(pcm)}h", *pcm))
    meta["scenarios"][name] = {"seconds": round(len(pcm) / 16000, 1), "segments": segs}
    print(name, meta["scenarios"][name]["seconds"])
json.dump(meta, open(f"{OUT}/meta.json", "w"), ensure_ascii=False, indent=1)
