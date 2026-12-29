-- 닉네임과 비밀번호 로그인. 값은 '소금.해시'이고, 비밀번호 원문은 받지 않는다. 예전 코드도 돌도록 더하기만 한다.
ALTER TABLE users ADD COLUMN password TEXT;
