# 이름 원본 데이터

- 출처: https://github.com/sigpwned/popular-names-by-country-dataset (CC0 1.0)
- 내려받은 날: 2026-12-09
- 가공: `node scripts/build-names.mjs` → `src/data/names.ts` (부족한 나라는 `scripts/names-supplement.mjs`로 보충)

## 성씨 보충

- `us-surnames.csv`: 2010 Census surnames(미국 인구조사국, 공공 저작물)에서 상위 1,500개와 히스패닉 비율이 85% 이상인 성 600개만 뽑았다. https://www.census.gov/topics/population/genealogy/data/2010_surnames.html
- `faker/`: [faker-js](https://github.com/faker-js/faker)(MIT, `faker/LICENSE`)의 이탈리아·체코·네덜란드 성과 스페인어 악센트 표기. 배포본에는 `public/licenses/faker.txt`로 함께 싣는다.
- `scripts/names-supplement.mjs`, `scripts/names-extra.mjs`: 직접 쓴 목록.
