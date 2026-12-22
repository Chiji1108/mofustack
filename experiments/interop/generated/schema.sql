CREATE TABLE receipts (
  "id" TEXT NOT NULL PRIMARY KEY,
  "title" TEXT NOT NULL,
  "seats" INTEGER NOT NULL CHECK ("seats" BETWEEN 0 AND 9007199254740991),
  "balance" INTEGER NOT NULL,
  "sequence" BLOB NOT NULL CHECK (length("sequence") = 8),
  "reference" TEXT NOT NULL,
  "price" TEXT NOT NULL,
  "currency" TEXT NOT NULL,
  "ratio" REAL NOT NULL CHECK (abs("ratio") <= 1.7976931348623157e308),
  "paid" INTEGER NOT NULL CHECK ("paid" IN (0,1)),
  "day" TEXT NOT NULL,
  "opens" TEXT NOT NULL,
  "created_at" TEXT NOT NULL CHECK (length("created_at") = 30),
  "ticket" BLOB NOT NULL,
  "memo" TEXT,
  "memo_present" INTEGER NOT NULL CHECK ("memo_present" IN (0,1) AND ("memo_present" = 1 OR "memo" IS NULL))
) STRICT;
