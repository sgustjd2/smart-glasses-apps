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
SCRIPT2 = [
 "이번 시간에는 고객의 마음을 움직이는 글쓰기를 배워 보겠습니다.",
 "좋은 제목은 읽는 사람이 얻을 이익을 분명하게 보여 줍니다.",
 "제목은 20자 안팎으로 줄이고 어려운 한자어는 피하세요.",
 "본문은 결론부터 쓰고 근거를 2가지 이상 붙이는 것이 좋습니다.",
 "한 문장에는 한 가지 생각만 담아야 오해가 생기지 않습니다.",
 "블로그 방문자의 60%는 첫 문단만 읽고 떠난다고 합니다.",
 "그래서 첫 문단에는 가장 중요한 이야기를 먼저 꺼내야 합니다.",
 "SNS 홍보 문구는 친구에게 말하듯이 편하게 써 보세요.",
 "마지막에는 독자가 바로 할 수 있는 행동을 한 가지만 알려 주세요.",
 "자, 이제 옆 사람과 짝을 지어 서로의 글을 고쳐 보겠습니다.",
]
# (목소리, 순서). 추적기 값을 정할 때 쓰지 않은 검증용이다.
SC2 = {
 "check-adlib": ("Yuna", [0, 1, 2, 3, A("이 부분은 제가 책을 쓰면서 가장 많이 틀렸던 부분이에요. 꼭 기억해 두세요."), 4, 5, 6, 7, 8, 9]),
 "check-skip": ("Yuna", [0, 1, 2, 6, 7, 8, P(3), 3, 4, 5]),
}
def say(text, rate, voice="Yuna"):
    with tempfile.TemporaryDirectory() as d:
        a = os.path.join(d, "a.aiff"); 
        subprocess.run(["say", "-v", voice, "-r", str(rate), "-o", a, text], check=True)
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
for name, (voice, items) in SC2.items():
    pcm = [0] * 8000; segs = []
    for it in items:
        if isinstance(it, tuple) and it[0] == "pause": pcm += [0] * int(16000 * it[1]); continue
        text, line = (it[1], None) if isinstance(it, tuple) else (SCRIPT2[it], it)
        s = len(pcm) / 16000; pcm += say(text, 180, voice); segs.append({"line": line, "text": text, "start": round(s, 2), "end": round(len(pcm) / 16000, 2)}); pcm += [0] * 6400
    pcm += [0] * 32000
    open(f"{OUT}/{name}.pcm", "wb").write(struct.pack(f"<{len(pcm)}h", *pcm))
    meta["scenarios"][name] = {"seconds": round(len(pcm) / 16000, 1), "segments": segs, "script": SCRIPT2}
json.dump(meta, open(f"{OUT}/meta.json", "w"), ensure_ascii=False, indent=1)
