# Third-party code

이 앱은 외부 패키지를 쓰지 않는다. 아래 코드는 원리를 옮겨 와 우리 코드로 다시 썼고, 라이선스에 따라 저작권 고지를 남긴다.

## perfect-freehand

`src/core/brush.js`의 펜 윤곽(`strokePoints`, `outline`)은 perfect-freehand를 바탕으로 했다.
https://github.com/steveruizok/perfect-freehand

```
MIT License

Copyright (c) 2021 Stephen Ruiz Ltd

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Klecks

`src/core/draw.js`(그림 방의 레이어)는 Klecks의 레이어 모델을 따랐다: 이름, 보이기, 불투명도, 섞는 방식(캔버스의 합성 방식 이름 그대로), 순서, 최대 16개. 코드를 옮기지는 않았고 구조와 값의 이름을 따랐다.
https://github.com/bitbof/klecks

```
MIT License

Copyright (c) 2026 bitbof (bitbof.com)
```

## Flutter (VelocityTracker, LeastSquaresSolver)

`src/core/fling.js`의 손가락 속도(`VelocityTracker`, `fitPolynomial`)는 Flutter의 `velocity_tracker.dart`, `lsq_solver.dart`를 옮겼다: 마지막 100ms(최대 20점)를 지나는 최소제곱 2차식의 지금 기울기, 40ms 넘게 끊기면 그 앞은 버림, 40ms 멈춰 있으면 속도 0.
https://github.com/flutter/flutter

```
Copyright 2014 The Flutter Authors. All rights reserved.

Redistribution and use in source and binary forms, with or without modification,
are permitted provided that the following conditions are met:

    * Redistributions of source code must retain the above copyright
      notice, this list of conditions and the following disclaimer.
    * Redistributions in binary form must reproduce the above
      copyright notice, this list of conditions and the following
      disclaimer in the documentation and/or other materials provided
      with the distribution.
    * Neither the name of Google Inc. nor the names of its
      contributors may be used to endorse or promote products derived
      from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS BE LIABLE FOR
ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
(INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON
ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

## lazy-brush

`src/core/brush.js`의 손떨림 보정(`LazyBrush`)은 lazy-brush를 옮겼다: 붓이 손에 매인 줄 끝에 있어서, 손이 줄 길이 안에서 움직이면 그대로 있고 더 가면 줄 길이만큼 뒤에서 끌려온다.
https://github.com/dulnan/lazy-brush

```
Copyright 2018 Jan Hug <me@dulnan.net>

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit
persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the
Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```

## Klecks의 스케치 붓 (Harmony)

`src/core/brush.js`의 `sketchLines`는 Klecks의 `sketchy-brush.ts`(Mr.doob의 Harmony에서 온 붓)를 옮겼다: 새 점마다 가까운 앞 점들과 옅은 선으로 잇되, 가까울수록 자주. 무작위는 우리 해시로 바꿔서 모든 기기에서 같은 선이 나온다. 라이선스는 위 Klecks(MIT)와 같다.

## Easy-Brush

`src/core/brush.js`의 `crayonMarks`(크레용)는 Easy-Brush의 붓 다이내믹스(크기·기울기·둥글기 흔들기, 흩뿌림, 세기 흔들기)를 옮겼다.
https://github.com/DQLean/Easy-Brush

```
Copyright (c) [2024] [dqlean]

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## 심플렉스 잡음 (Klecks의 perlin.ts)

`src/core/noise.js`의 `simplex2`는 Klecks가 쓰는 심플렉스 잡음을 옮겼다. 원래 Stefan Gustavson의 코드(Peter Eastman 최적화, Joseph Gentle의 JavaScript)로, 원저자가 공개 영역(public domain)에 두었다: "You may use it as you see fit, but attribution is appreciated." 연필 끝(Klecks의 분필 모양, `chalkAlpha`)을 만드는 데 쓴다.

## vaul

`src/core/fling.js`의 `gripThrow`는 vaul(서랍 컴포넌트)의 끌어 닫기 기준을 따랐다: 놓을 때 빠르기가 0.4px/ms를 넘거나(`VELOCITY_THRESHOLD`) 패널 크기의 4분의 1 이상 끌면(`CLOSE_THRESHOLD`) 받아들이고, 아니면 제자리로. 열리고 닫히는 움직임 곡선 `cubic-bezier(0.32, 0.72, 0, 1)`도 vaul과 같다.
https://github.com/emilkowalski/vaul

```
MIT License

Copyright (c) 2023 Emil Kowalski

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```

## SwiftF0

`src/audio/swiftf0.js`는 SwiftF0(음높이 신경망)를 외부 패키지 없이 JavaScript로 옮긴 것이다: 앞단(세 가지 STFT를 128개 로그 띠로 모으기), 합성곱 신경망, 음높이와 확신도 읽기. `src/audio/swiftf0-weights.js`의 가중치는 swift-f0 0.3.0 패키지의 `model.onnx`에서 `tools/swiftf0-export.py`로 꺼냈다. `src/audio/segment.js`의 `segmentPitch`는 SwiftF0의 `segment_notes`(음과 쉼을 가장 작은 비용으로 나누는 동적 계획법)를 바탕으로 했고, 음절 시작에서 새 음을 싸게 하는 것과 배음 바로잡기는 우리가 더했다.
https://github.com/lars76/swift-f0

```
MIT License

Copyright (c) 2025-2026 Lars Nieradzik

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

`src/audio/intent.js`의 조 찾기는 Krumhansl과 Kessler(1982)가 사람에게 들려 재서 낸 조성 프로필 숫자(장조·단조 각 12개)를 쓴다. 논문의 측정값이라 코드 라이선스는 없다.

정확도를 잴 때만 이 컴퓨터 안에서 HumTrans(CC BY-NC 4.0)와 Vocadito(CC BY 4.0) 녹음을 썼다. 그 녹음과 정답은 저장소에 넣지 않았다(`out/`, git에 없음).

## Klecks의 채우기 (생각만)

`src/core/fill.js`의 채우기(물감통)는 Klecks(MIT)의 채우기에서 생각을 얻었다: 색이 허용 오차 안이면 같은 곳으로 보고, 채운 곳을 1~2픽셀 키워 선의 부드러운 가장자리 밑까지 채운다(흰 틈이 안 남게). 코드는 옮기지 않고 새로 썼다(스캔라인 채우기, 픽셀 모서리를 따라 윤곽 잇기, Ramer–Douglas–Peucker 단순화). 채운 곳은 윤곽(바깥과 구멍)으로 저장해서 모든 화면에서 같게 그려진다.

## 문지르기 (libmypaint·Krita, 생각만)

`src/ui/ink.js`의 문지르기(`smudgeAlong`)는 libmypaint(ISC)의 문지르기 붓과 Krita(GPL, 생각만)의 '번지기(smearing)' 문지르기에서 생각을 얻었다: 붓 자국마다 바로 앞 자리의 그림 한 조각을 들어 지금 자리에 일부만 내려놓는다. 코드는 옮기지 않고 캔버스 합성으로 새로 썼다(부드러운 둥근 가면, 투명함까지 섞는 `destination-out` + `lighter`). 같은 획을 같은 차례로 그리면 어느 화면에서나 같게 번진다.

## 그려서 맞히기 (scribble.rs·Skribblrs.io, 생각만)

`src/core/game.js`의 그려서 맞히기는 scribble.rs(BSD-3-Clause)와 Skribblrs.io(MIT)에서 스크리블류 놀이의 판 흐름(차례로 그리는 사람, 세 낱말 중 고르기, 시간이 갈수록 늘어나는 힌트, 빨리 맞힐수록 큰 점수, 맞힌 사람마다 그린 사람 점수)을 읽고 따랐다. 코드는 옮기지 않았다. 힌트는 한국어 초성으로 새로 만들었고, 낱말 목록(`src/core/words.js`)은 우리가 직접 썼다.

## 아트크래프트 (ArtCraft, MIT 또는 Apache-2.0: 구조와 규칙을 읽고 우리 것으로 다시 씀)

https://github.com/storytold/artcraft 를 받아 `frontend/libs/components/pagedraw`(그림 화면)와 `moodboard`(무드보드)를 읽었다. 그 코드는 React·Konva·Tailwind로 되어 있어 그대로 붙일 수 없어서, 다음을 우리 뼈대(외부 패키지 없음)에 다시 썼다.
- `SideToolbar.tsx`의 배치: 화면 가장자리의 세로 유리 막대, 아이콘만, 지금 붓 버튼에 지금 색, 누르면 옆으로 나오는 작은 창(색·크기) → `src/ui/ink.js`의 `drawInkTools`(그리기 도구 막대와 붓·색·지우개 창).
- `PaintSurface.tsx`의 투명 배경(체커보드 무늬)과 배경색 도구 → 그림 방의 '종이'(`src/core/draw.js`의 `PAPERS`·`paperOps`, `src/ui/draw-room.js`).
- `moodboard/interactions/useSelection.ts`의 올가미 고르기(둘러싼 것 대부분이 들어 있으면 잡힘) → `src/core/ink.js`의 `strokesWithinLoop`(선의 점 절반 넘게 안이거나 가운데가 안).
- (12월 11일, 12월 9일 판 ff18747) `PaintSurface.tsx`의 붓 커서: 펜 끝에 붓의 실제 지름(크기의 절반이 반지름)으로 붓 색을 채운 고리와 옅은 테, 지우개는 옅은 속과 진한 테, 화면 확대와 상관없이 그리는 굵기 그대로, 그림 위에서는 시스템 화살표를 숨김 → `src/ui/ink.js`의 `ringAt`·`ringLook`(모든 그리기 방이 같이 쓰는 그리기 층; 마우스와 띄운 펜에서, 펜이 닿으면 선이 크기를 보여 주므로 숨김).
- (12월 11일) 영상 편집기(`video-editor`, OpenCut을 옮긴 것)의 합성 방식(`services/renderer/compositor/wasm-compositor.ts`: 레이어마다 그림을 한 번 그려 두고 바뀔 때만 다시, 겹치기는 그래픽카드) → 문지르기를 점마다 그림을 읽지 않고 영역마다 한 번 읽어 숫자로 섞음(`src/core/smudge.js`, `src/ui/ink.js`의 `smudgeAlong`).

Copyright (c) 2026 ArtCraft Team and the ArtCraft contributors. MIT License 또는 Apache License 2.0. OpenCut 부분은 OpenCut의 MIT License.


## Squoosh의 공유 받기 (Apache-2.0, 생각만)

`src/sw.js`와 `src/ui/share-in.js`의 '공유로 받기'(녹음 앱의 '공유' → 이 앱, Web Share Target)는 Squoosh(GoogleChromeLabs/squoosh, Apache-2.0)가 공유받은 파일을 받는 방식을 따랐다: manifest의 `share_target`(POST, multipart), 서비스 워커가 그 POST를 받아 앱 주소로 돌려보냄(303). 코드는 옮기지 않았다. 우리는 파일을 메시지로 넘기지 않고 Cache Storage에 두었다가 `?shared=`로 연 앱이 꺼낸다(앱이 늦게 열려도 잃지 않게).

## GIF로 저장 (gifenc, MIT: 쓰는 차례와 LZW 묶는 법을 읽고 새로 씀)

`src/core/gif.js`는 gifenc(Matt DesLauriers, MIT)를 받아 읽고 우리 것으로 새로 썼다. 가져온 것: GIF89a 파일의 차례(머리, 색 표, NETSCAPE2.0 반복 블록, 장마다 그림 조절 확장과 그림 블록), LZW 부호를 255바이트 조각에 아래 비트부터 채우는 법과 부호 길이가 늘어나는 때(gifenc는 Kevin Weiner의 인코더와 옛 `compress` 프로그램에서 왔다). 사전은 우리 식으로(앞 부호와 다음 색으로 바로 찾는 표, 세대 번호로 비움). gifenc의 색 줄이기(PnnQuant)는 GPL 줄기(mtPaint)에서 왔다고 적혀 있어 옮기지 않았고, 색을 거친 칸으로 세는 생각만 썼다. 256색으로 줄이기는 메디안 컷(Heckbert 1982)을 오차가 가장 큰 상자부터, 두 쪽 오차가 가장 작아지는 자리에서 자르는 식으로 새로 썼다. 장마다 앞 장과 달라진 네모만 쓰는 것은 gifsicle의 최적화 생각이다(코드는 보지 않음).

```
The MIT License (MIT)
Copyright (c) 2017 Matt DesLauriers

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE
OR OTHER DEALINGS IN THE SOFTWARE.
```

## Google Ink의 선 다듬기 (Apache-2.0: 슬라이딩 창 방식을 JavaScript로 옮김)

`src/core/stroke-model.js`는 Google Ink(안드로이드 Jetpack Ink의 바탕)의 `strokes/internal/stroke_input_modeler/sliding_window_input_modeler.cc`를 읽고 JavaScript로 옮긴 것이다: 점마다 그 둘레 20ms 동안 펜이 지나간 길을 평균한다(입력 사이를 곧은 길로 보고 사다리꼴로 더함), 입력이 드문 곳은 채움(1초에 60개 이상, 한 틈에 100개까지), 앞 점과 가까운 점은 버림, 양 끝에서는 창이 0으로 좁아져 선이 펜에서 시작하고 펜에서 끝남, 창이 지나간 점은 굳어서 다시 바뀌지 않음(그래서 한 번만 그림), 굳지 않은 점과 예측한 점은 입력마다 다시 셈. 바꾼 것: 좌표를 0.1 단위·힘을 정수로 저장, 같은 시각의 입력을 0.001ms씩 밀어 순서를 지킴, 오래된 입력을 버리는 자리를 굳은 마지막 점 기준으로.
https://github.com/google/ink

```
Copyright 2025 Google LLC

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
```

## Lucide (ISC: 표시 두 개의 선을 따라 그림)

`src/ui/dom.js`의 `hand`(화이트보드 '이동')와 `ordered`(순서 1·2)는 Lucide의 `hand`·`list-ordered`를 보고 우리 선 굵기와 크기로 다시 그린 것이다. 나머지 표시는 우리 것.
https://github.com/lucide-icons/lucide

```
ISC License

Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT). All other copyright (c) for Lucide are held by Lucide Contributors 2022.

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
```

## mp4-muxer (MIT: 영상 상자들이 놓이는 차례를 읽고 우리 것으로 새로 씀)

https://github.com/Vanilagy/mp4-muxer — Copyright (c) 2023 Vanilagy, MIT License.
`src/video/film-file.js`의 쓰는 쪽(ftyp, moov, mdat과 그 안의 상자)이 이 코드의 `box.ts`를 읽고 쓴 것이다. 읽는 쪽과 소리를 옮기는 것은 우리 것.

