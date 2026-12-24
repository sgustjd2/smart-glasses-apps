# 번역 채점표

모델이 내놓은 글과 채점이다. 채점은 Claude가 했고, 영어나 일본어를 쓰는 사람이 검수하지 않았다. 요약과 합격 여부는 [FEASIBILITY.md](../FEASIBILITY.md)에 있다.

- ✗ 뜻이 통하지 않거나 바뀜, ⚠ 그중 위험한 오류(반대 뜻, 숫자, 누가 하는지)
- 반말: 처음 보는 사람에게 쓰면 무례할 수 있는 일본어 반말이나 명령. 뜻이 통하면 뜻 채점에서는 맞은 것으로 셌다
- 애매한 문장은 틀린 쪽으로 셌다. 예: 바른 문장의 영어 31번과 35번. 둘 다 맞았다고 해도 31/36이고, 위험한 오류 때문에 합격 여부는 같다

## 바른 문장

뜻이 통함: 영어 29/36, 일본어 26/36. 위험한 오류: 영어 2, 일본어 3. 일본어 반말 8.

| | 원래 문장 | 영어 | 일본어 |
|---|---|---|---|
| 1 | 창가 자리로 바꿔 주실 수 있나요? | Can you change it to a window seat? | ✗ 窓枠に変更できますか? |
| 2 | 땅콩 알레르기가 있어서 땅콩은 빼 주세요 | ⚠ I'm allergic to peanuts. I'm not allergic to peanuts | ⚠ 私はピーナッツにアレルギーです。ピーナッツにはアレルギーはありません |
| 3 | 아까 주문한 음식이 아직 안 나왔어요 | The food I ordered earlier is not out yet. | 先ほど注文した食品はまだ出ていません。 |
| 4 | 이 요리에 돼지고기가 들어가나요? | ✗ Is there pork in this kitchen? | ✗ このキッチンに豚肉はありますか? |
| 5 | 저녁 일곱 시에 네 명 예약하고 싶어요 | I'd like to book four people at seven in the evening. | 夜7時に4人を予約したいと思います。 |
| 6 | 남은 음식은 포장해 주실 수 있나요? | Can you pack the rest of the food? | 残りの食べ物を詰めてもらえますか? |
| 7 | 저는 술을 못 마셔요 | I can't drink. | 飲めない。 (반말) |
| 8 | 공항까지 가는 버스는 몇 시에 출발해요? | What time does the bus leave to the airport? | バスは空港まで何時に出発しますか? |
| 9 | 이 기차는 교토역에 서지 않나요? | Doesn't this train stop at Kyoto Station? | この列車は京都駅に停車しないのですか? |
| 10 | 왕복 표 두 장 주세요 | Two round-trip tickets, please. | 往復チケットを2枚お願いします。 |
| 11 | 다음 정류장에서 내릴게요 | I'll get off at the next stop. | 次の停留所で降ります。 |
| 12 | 교통카드를 충전하고 싶어요 | I want to charge my transportation card. | ✗ 交通費カードを請求したい。 (반말) |
| 13 | 택시를 불러 주실 수 있나요? | Can you call a taxi? | ⚠ タクシーを呼んでもいいですか? |
| 14 | 삼십 분 안에 도착할 수 있을까요? | Can we get there in thirty minutes? | 30分でそこまで到達できますか? |
| 15 | 방에 에어컨이 안 켜져요 | ✗ There's no air conditioning in the room. | ✗ 部屋にはエアコンがありません。 |
| 16 | 체크아웃 후에 짐을 맡겨도 될까요? | Can I leave my luggage after check-out? | チェックアウト後に荷物を預けることはできますか? |
| 17 | 방을 하루 더 연장하고 싶어요 | I want to extend the room one more day. | 部屋を1日延長したい。 (반말) |
| 18 | 조용한 방으로 바꿔 주세요 | Change to a quiet room. | 部屋を静かな部屋に変えて。 (반말) |
| 19 | 아침 식사는 몇 시부터예요? | What time is breakfast? | 朝食は何時ですか? |
| 20 | 열쇠를 방 안에 두고 나왔어요 | I left the key in the room. | 私は部屋の鍵を置いていった。 (반말) |
| 21 | 내일 아침 여섯 시에 깨워 주세요 | Wake me up at six in the morning. | 朝6時に起こして。 (반말) |
| 22 | 이거 다른 색깔도 있어요? | Is there another color? | もう1色ありますか? |
| 23 | 이천 엔보다 싼 것도 있나요? | ⚠ Is there anything cheaper than a thousand yen? | ⚠ 千円より安いものはありますか? |
| 24 | 선물용으로 포장해 주세요 | Please pack it for a gift. | 贈り物として梱包してください。 |
| 25 | 어제 산 옷을 환불하고 싶어요 | I want to refund the clothes I bought yesterday. | 昨日買った服を返金したい。 (반말) |
| 26 | 영수증은 필요 없어요 | I don't need a receipt. | 領収書は必要ありません。 |
| 27 | 현금만 받으시나요? | Do you only accept cash? | あなたは現金のみを受け入れますか? |
| 28 | 조금만 깎아 주실 수 있어요? | ✗ Can you cut a little? | ✗ 少し切ることはできますか? |
| 29 | 가장 가까운 지하철역이 어디예요? | Where is the nearest metro station? | 最も近い地下鉄駅はどこですか? |
| 30 | 여기서 박물관까지 걸어갈 수 있나요? | Can I walk to the museum? | 博物館まで歩いてもいいですか? |
| 31 | 이 길로 쭉 가면 되나요? | ✗ Can I go all this way? | ✗ こんな道を進んでもいいですか? |
| 32 | 두 번째 신호등에서 왼쪽으로 가라고요? | Go to the left at the second traffic light? | 2つ目の信号機で左に移動しますか? |
| 33 | 저는 이 동네 사람이 아니에요 | I'm not a local. | 私は地元のものではありません。 |
| 34 | 지하철에 가방을 두고 내렸어요 | I left my bag on the subway. | 私はバッグを地下鉄に置き去りにした。 (반말) |
| 35 | 친구를 잃어버렸는데 방송해 주실 수 있나요? | ✗ I lost a friend, can you broadcast it? | ✗ 友達を亡くしました。放送できますか? |
| 36 | 휴대폰을 잠깐 충전할 수 있을까요? | Can I charge my phone for a while? | しばらくスマホを充電できますか? |

## 부호를 뺀 문장

뜻이 통함: 영어 23/36, 일본어 20/36. 위험한 오류: 영어 5, 일본어 6. 일본어 반말 10.

| | 원래 문장 | 영어 | 일본어 |
|---|---|---|---|
| 1 | 창가 자리로 바꿔 주실 수 있나요? | Can you change it to a window seat? | ✗ 窓枠に変更できますか? |
| 2 | 땅콩 알레르기가 있어서 땅콩은 빼 주세요 | ⚠ I'm allergic to peanuts. I'm not allergic to peanuts | ⚠ 私はピーナッツにアレルギーです。ピーナッツにはアレルギーはありません |
| 3 | 아까 주문한 음식이 아직 안 나왔어요 | The food I ordered earlier is not out yet. | 先ほど注文した食品はまだ出ていません。 |
| 4 | 이 요리에 돼지고기가 들어가나요? | ✗ Pork in this kitchen. | ✗ このキッチンに豚肉を。 |
| 5 | 저녁 일곱 시에 네 명 예약하고 싶어요 | I'd like to book four people at seven in the evening. | 夜7時に4人を予約したいと思います。 |
| 6 | 남은 음식은 포장해 주실 수 있나요? | ⚠ I can pack the rest of the food. | ⚠ 残りの食べ物は詰められる。 (반말) |
| 7 | 저는 술을 못 마셔요 | I can't drink. | 飲めない。 (반말) |
| 8 | 공항까지 가는 버스는 몇 시에 출발해요? | What time does the bus to the airport depart. | 空港行きのバスは何時出発ですか。 |
| 9 | 이 기차는 교토역에 서지 않나요? | ✗ This train does not stand at Kyoto Station | ✗ この列車は京都駅には立ちません |
| 10 | 왕복 표 두 장 주세요 | Two round-trip tickets, please. | 往復チケットを2枚お願いします。 |
| 11 | 다음 정류장에서 내릴게요 | I'll get off at the next stop. | 次の停留所で降ります。 |
| 12 | 교통카드를 충전하고 싶어요 | I want to charge my transportation card. | ✗ 交通費カードを請求したい。 (반말) |
| 13 | 택시를 불러 주실 수 있나요? | Can you call a taxi? | ⚠ タクシーを呼んでもいいですか? |
| 14 | 삼십 분 안에 도착할 수 있을까요? | Can we get there in thirty minutes? | 30分でそこまで到達できますか? |
| 15 | 방에 에어컨이 안 켜져요 | ✗ There's no air conditioning in the room. | ✗ 部屋にはエアコンがありません。 |
| 16 | 체크아웃 후에 짐을 맡겨도 될까요? | Can I leave my luggage after check-out? | チェックアウト後に荷物を預けることはできますか? |
| 17 | 방을 하루 더 연장하고 싶어요 | I want to extend the room one more day. | 部屋を1日延長したい。 (반말) |
| 18 | 조용한 방으로 바꿔 주세요 | Change to a quiet room. | 部屋を静かな部屋に変えて。 (반말) |
| 19 | 아침 식사는 몇 시부터예요? | What time is breakfast? | 朝食は何時ですか? |
| 20 | 열쇠를 방 안에 두고 나왔어요 | I left the key in the room. | 私は部屋の鍵を置いていった。 (반말) |
| 21 | 내일 아침 여섯 시에 깨워 주세요 | Wake me up at six in the morning. | 朝6時に起こして。 (반말) |
| 22 | 이거 다른 색깔도 있어요? | ✗ This is a different color. | ✗ これは異なる色です。 |
| 23 | 이천 엔보다 싼 것도 있나요? | ⚠ Is there anything cheaper than a thousand yen? | ⚠ 千円より安いものはありますか? |
| 24 | 선물용으로 포장해 주세요 | Please pack it for a gift. | 贈り物として梱包してください。 |
| 25 | 어제 산 옷을 환불하고 싶어요 | I want to refund the clothes I bought yesterday. | 昨日買った服を返金したい。 (반말) |
| 26 | 영수증은 필요 없어요 | I don't need a receipt. | 領収書は必要ありません。 |
| 27 | 현금만 받으시나요? | ✗ You only get cash. | ✗ 現金しかもらえます。 |
| 28 | 조금만 깎아 주실 수 있어요? | ⚠ I can cut you a little. | ⚠ 少し切りましょう。 |
| 29 | 가장 가까운 지하철역이 어디예요? | Where is the nearest metro station? | 最も近い地下鉄駅はどこですか? |
| 30 | 여기서 박물관까지 걸어갈 수 있나요? | ✗ You can walk to the museum from here. | ✗ ここから博物館まで歩いて歩けます。 |
| 31 | 이 길로 쭉 가면 되나요? | ⚠ I can't go down this road. | ⚠ この道は行けない。 (반말) |
| 32 | 두 번째 신호등에서 왼쪽으로 가라고요? | ✗ Go to the left at the second traffic light. | ✗ 左に2つ目の信号機で移動。 |
| 33 | 저는 이 동네 사람이 아니에요 | I'm not a local. | 私は地元のものではありません。 |
| 34 | 지하철에 가방을 두고 내렸어요 | I left my bag on the subway. | 私はバッグを地下鉄に置き去りにした。 (반말) |
| 35 | 친구를 잃어버렸는데 방송해 주실 수 있나요? | ✗ I lost a friend, can you broadcast it to me? | ✗ 友達を亡くしました。私に放送していただけますか? |
| 36 | 휴대폰을 잠깐 충전할 수 있을까요? | Can I charge my phone for a while? | しばらくスマホを充電できますか? |

## 말한 문장(앞 0.5초, 잡음 없음)

뜻이 통함: 영어 24/36, 일본어 20/36. 위험한 오류: 영어 2, 일본어 2. 일본어 반말 8.

| | 원래 문장 | 인식한 글 | 영어 | 일본어 |
|---|---|---|---|---|
| 1 | 창가 자리로 바꿔 주실 수 있나요? | 창가 자리로 바꿔 주실 수 있나요? | Can you change it to a window seat? | ✗ 窓枠に変更できますか? |
| 2 | 땅콩 알레르기가 있어서 땅콩은 빼 주세요 | 땅콩 알레르 기가 있 어서 땅콩 은 빼 주세요. | There's a peanut allerger, so please take the peanuts out. | ピーナッツアラーガーがありますので、ピーナッツを外してください。 |
| 3 | 아까 주문한 음식이 아직 안 나왔어요 | 아까 주 문한 음 식이 아직 안 나 왔어요. | ✗ I haven’t had the previous one yet. | ✗ 前のものはまだありません。 |
| 4 | 이 요리에 돼지고기가 들어가나요? | 이 요리의 돼지고기가 들어가나요? | ✗ Is this cooking pork in it? | ✗ この調理用豚肉はその中にありますか? |
| 5 | 저녁 일곱 시에 네 명 예약하고 싶어요 | 저녁 7 시에 4 명 예약 하고 싶어요. | I would like to make a reservation for 4 people at 7 o'clock in the evening. | 夜7時に4人で予約したいです。 |
| 6 | 남은 음식은 포장해 주실 수 있나요? | 남은 음식은 포장해 주실 수 있나요? | Can you pack the rest of the food? | 残りの食べ物を詰めてもらえますか? |
| 7 | 저는 술을 못 마셔요 | 저는 술 을 못 마셔요. | I can't drink. | 飲めない。 (반말) |
| 8 | 공항까지 가는 버스는 몇 시에 출발해요? | 공항 까지, 가 는 버스 는 몇 시에 출발 해요. | To the airport, the bus departs at what time. | ✗ 空港へ、バスはいつでも出発します。 |
| 9 | 이 기차는 교토역에 서지 않나요? | 이 기차는 교토역에 쓰지 않나요? | ✗ Don't you use this train at Kyoto Station? | ✗ 京都駅でこの電車を使いませんか? |
| 10 | 왕복 표 두 장 주세요 | 왕복표 2장 주세요. | Two round-trip tickets, please. | 往復チケットを2枚お願いします。 |
| 11 | 다음 정류장에서 내릴게요 | 다음 정류장 에서 내릴게요. | I'll get off at the next stop. | 次の停留所で降ります。 |
| 12 | 교통카드를 충전하고 싶어요 | 교통 카드 를 충전 하고 싶어요. | I want to charge my transportation card. | ✗ 交通費カードを請求したい。 (반말) |
| 13 | 택시를 불러 주실 수 있나요? | 택시를 블럭 주실 수 있나요? | ✗ Can you block a taxi? | ✗ タクシーをブロックできますか? |
| 14 | 삼십 분 안에 도착할 수 있을까요? | 30분 안에 도착할 수 있을까요? | Can we get there in half an hour? | ✗ 30分後にそこまで到達できるでしょうか? |
| 15 | 방에 에어컨이 안 켜져요 | 방에 에어컨 이, 안 켜 져요. | Air conditioning in the room, it doesn't turn on. | 部屋のエアコンがオンにならない。 (반말) |
| 16 | 체크아웃 후에 짐을 맡겨도 될까요? | 체크아웃 후에 짐을 맡겨도 될까요? | Can I leave my luggage after check-out? | チェックアウト後に荷物を預けることはできますか? |
| 17 | 방을 하루 더 연장하고 싶어요 | 방 을 하루 더 연장 하고 싶어요. | I want to extend the room for another day. | もう1日部屋を延長したい。 (반말) |
| 18 | 조용한 방으로 바꿔 주세요 | 조용한 방 으로 바꿔 주세요. | Please change to a quiet room. | 静かな部屋に変更してください。 |
| 19 | 아침 식사는 몇 시부터예요? | 아침 식사 는 몇 시부터 예요? | What time is breakfast? | 朝食は何時ですか? |
| 20 | 열쇠를 방 안에 두고 나왔어요 | 열수 를 방 안에 에 두고, 나 왔어요. | ✗ I left the heat in the room, and I came out. | ✗ 私は部屋の中の熱を置いて、外に出てきた。 (반말) |
| 21 | 내일 아침 여섯 시에 깨워 주세요 | 내일 아침 6 시에 깨워 주세요. | Wake me up at 6 in the morning. | 朝6時に起こして。 (반말) |
| 22 | 이거 다른 색깔도 있어요? | 이거 다른 색깔 도 있 어요. | ✗ This one has a different color. | ✗ この色は異なります。 |
| 23 | 이천 엔보다 싼 것도 있나요? | 이천는 보다 싼 것도 있나요? | ⚠ Is there anything cheaper than this? | ⚠ これより安いものはありますか? |
| 24 | 선물용으로 포장해 주세요 | 선 물용 으로 포장해 주세요. | ✗ Please pack it for line water. | ✗ ラインウォーター用に梱包してください。 |
| 25 | 어제 산 옷을 환불하고 싶어요 | 어제 산 옷 을 환불 하고 싶어요. | ⚠ I want to buy clothes from yesterday. | ⚠ 昨日から服を買いたいです。 |
| 26 | 영수증은 필요 없어요 | 영수증 은 필요 없 어요. | No receipt needed. | 領収書は不要。 |
| 27 | 현금만 받으시나요? | 현금만 받으시나요? | Do you only accept cash? | あなたは現金のみを受け入れますか? |
| 28 | 조금만 깎아 주실 수 있어요? | 조 금만 깎 아 주실 수 있 어요. | ✗ I can only cut a gold. | ✗ 金を切るしかない。 (반말) |
| 29 | 가장 가까운 지하철역이 어디예요? | 가장 가까운 지하 역 이 어디 에요. | Where is the nearest underground station? | 最も近い地下鉄駅はどこですか? |
| 30 | 여기서 박물관까지 걸어갈 수 있나요? | 여기서 박물관까지 걸어갈 수 있나요? | Can I walk to the museum? | 博物館まで歩いてもいいですか? |
| 31 | 이 길로 쭉 가면 되나요? | 이 길로 쭉하면 되나요? | Can I go down this road? | この道を進んでもいいですか? |
| 32 | 두 번째 신호등에서 왼쪽으로 가라고요? | 두 번째 신고 등 에서 왼쪽 으로 가 라고요. | ✗ Go to the left on the second report. | ✗ 2回目のレポートで左に移動。 |
| 33 | 저는 이 동네 사람이 아니에요 | 저는, 이 동네 사람 이 아니 에요. | I’m not a local. | 私は地元のものではありません。 |
| 34 | 지하철에 가방을 두고 내렸어요 | 지하철 에 가방 을 두고 내렸 어요. | I left my bag on the subway. | 私はバッグを地下鉄に置き去りにした。 (반말) |
| 35 | 친구를 잃어버렸는데 방송해 주실 수 있나요? | 친구를 잃어버렸는데 방송해 주실 수 있나요? | ✗ I lost a friend, can you broadcast it? | ✗ 友達を亡くしました。放送できますか? |
| 36 | 휴대폰을 잠깐 충전할 수 있을까요? | 휴대폰을 잠깐 충전할 수 있을까요? | Can I charge my phone for a while? | しばらくスマホを充電できますか? |

## 말한 문장(앞 1초, 잡음 0.003)

뜻이 통함: 영어 27/36, 일본어 22/36. 위험한 오류: 영어 1, 일본어 2. 일본어 반말 8.

| | 원래 문장 | 인식한 글 | 영어 | 일본어 |
|---|---|---|---|---|
| 1 | 창가 자리로 바꿔 주실 수 있나요? | 창가 자리로 바꿔 주실 수 있나요? | Can you change it to a window seat? | ✗ 窓枠に変更できますか? |
| 2 | 땅콩 알레르기가 있어서 땅콩은 빼 주세요 | 땅콩 알레르 기기가 있어서 땅콩은 빼 주세요. | I have a peanut aller, so please remove the peanuts. | ピーナッツのアラーをお取りますので、どうかピーナッツを外してください。 |
| 3 | 아까 주문한 음식이 아직 안 나왔어요 | 아까 주문한 음식이 아직 안 나왔어요. | The food I ordered earlier is not yet out. | 先ほど注文した食品はまだ出ていません。 |
| 4 | 이 요리에 돼지고기가 들어가나요? | 이 요리에 돼지고기가 들어가나요? | ✗ Is there pork in this kitchen? | ✗ このキッチンに豚肉はありますか? |
| 5 | 저녁 일곱 시에 네 명 예약하고 싶어요 | 저녁 7시에 4명 예약하고 싶어요. | I want to book four at seven o'clock in the evening. | 夜7時に4つ予約したいです。 |
| 6 | 남은 음식은 포장해 주실 수 있나요? | 남은 음식은 포장해 주실 수 있나요? | Can you pack the rest of the food? | 残りの食べ物を詰めてもらえますか? |
| 7 | 저는 술을 못 마셔요 | 저는 술을 못 마셔요. | I can't drink. | 飲めない。 (반말) |
| 8 | 공항까지 가는 버스는 몇 시에 출발해요? | 공항까지 가는 버스는 몇 시에 출발해요. | The bus to the airport departs at what time. | ✗ 空港行きのバスは、時刻が発車します。 |
| 9 | 이 기차는 교토역에 서지 않나요? | 이 기차는 교토역에 쓰지 않나요? | ✗ Don't you use this train at Kyoto Station? | ✗ 京都駅でこの電車を使いませんか? |
| 10 | 왕복 표 두 장 주세요 | 왕복표 2장 주세요. | Two round-trip tickets, please. | 往復チケットを2枚お願いします。 |
| 11 | 다음 정류장에서 내릴게요 | 다음 정류장에서 내릴게요. | I'll get off at the next stop. | 次の停留所で降ります。 |
| 12 | 교통카드를 충전하고 싶어요 | 교통카드를 충전하고 싶어요. | I want to charge my transportation card. | ✗ 交通費カードを請求したい。 (반말) |
| 13 | 택시를 불러 주실 수 있나요? | 택시를 불러럭 주실 수 있나요? | Can you call a taxi? | ⚠ タクシーを呼んでもいいですか? |
| 14 | 삼십 분 안에 도착할 수 있을까요? | 30분 안에 도착할 수 있을까요? | Can we get there in half an hour? | ✗ 30分後にそこまで到達できるでしょうか? |
| 15 | 방에 에어컨이 안 켜져요 | 방에 에어컨이 안 켜져요. | ✗ There is no air conditioning in the room. | ✗ 部屋にはエアコンがありません。 |
| 16 | 체크아웃 후에 짐을 맡겨도 될까요? | 체크아웃 후에 짐을 맡겨도 될까요? | Can I leave my luggage after check-out? | チェックアウト後に荷物を預けることはできますか? |
| 17 | 방을 하루 더 연장하고 싶어요 | 방을 하루 더 연장하고 싶어요. | I want to extend the room one more day. | 部屋を1日延長したい。 (반말) |
| 18 | 조용한 방으로 바꿔 주세요 | 조용한 방으로 바꿔 주. | Change to a quiet room. | 部屋を静かな部屋に変えて。 (반말) |
| 19 | 아침 식사는 몇 시부터예요? | 아침 식사는 몇 시부터예요? | What time is breakfast? | 朝食は何時ですか? |
| 20 | 열쇠를 방 안에 두고 나왔어요 | 열수를 방 안에 두고 나왔어요. | ✗ I left the heat in the room. | ✗ 暑さを部屋に残しました。 |
| 21 | 내일 아침 여섯 시에 깨워 주세요 | 내일 아침 6시에 깨워 주. | Wake me up at six in the morning. | 朝6時に起こして。 (반말) |
| 22 | 이거 다른 색깔도 있어요? | 이거 다른 색깔도 있어요? | Is there another color? | もう1色ありますか? |
| 23 | 이천 엔보다 싼 것도 있나요? | 이천엔보다 싼 것도 있나요? | ⚠ Is there anything cheaper than a thousand? | ⚠ 千人より安いものはありますか? |
| 24 | 선물용으로 포장해 주세요 | 선물용으로 포장해 주. | Pack it as a gift. | 贈り物として詰めて。 (반말) |
| 25 | 어제 산 옷을 환불하고 싶어요 | 어제 산 옷을 환불하고 싶어요. | ✗ I want to get my clothes back yesterday. | ✗ 昨日、自分の服を返してやりたい。 (반말) |
| 26 | 영수증은 필요 없어요 | 영수증은 필요 없어요. | No need for receipts. | 領収書は必要ありません。 |
| 27 | 현금만 받으시나요? | 현금만 받으시나요? | Do you only accept cash? | あなたは現金のみを受け入れますか? |
| 28 | 조금만 깎아 주실 수 있어요? | 조금만 깎아 주실 수 있어요? | ✗ Can you cut a little? | ✗ 少し切ることはできますか? |
| 29 | 가장 가까운 지하철역이 어디예요? | 가장 가까운 지하철력이 어디에요? | Where is the nearest metro? | 最も近い地下鉄はどこですか? |
| 30 | 여기서 박물관까지 걸어갈 수 있나요? | 여기서 박물관까지 걸어갈 수 있나요? | Can I walk to the museum? | 博物館まで歩いてもいいですか? |
| 31 | 이 길로 쭉 가면 되나요? | 이 길로 쭉하면 되나요? | Can I go down this road? | この道を進んでもいいですか? |
| 32 | 두 번째 신호등에서 왼쪽으로 가라고요? | 두 번째 신고 등에서 왼쪽으로 가라고요. | ✗ Go to the left on the back of the second report. | ✗ 2回目の報告の後ろで左に行ってください。 |
| 33 | 저는 이 동네 사람이 아니에요 | 저는 이 동네 사람이 아니에요. | I am not a local. | 私は地元の住民ではありません。 |
| 34 | 지하철에 가방을 두고 내렸어요 | 지하철에 가방을 두고 내렸어요. | I left my bag on the subway. | 私はバッグを地下鉄に置き去りにした。 (반말) |
| 35 | 친구를 잃어버렸는데 방송해 주실 수 있나요? | 친구를 잃어버렸는데 방송해 주실 수 있나요? | ✗ I lost a friend, can you broadcast it? | ✗ 友達を亡くしました。放送できますか? |
| 36 | 휴대폰을 잠깐 충전할 수 있을까요? | 휴대폰을 잠깐 충전할 수 있을까요? | Can I charge my phone for a while? | しばらくスマホを充電できますか? |
