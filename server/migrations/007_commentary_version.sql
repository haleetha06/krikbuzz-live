-- Which version of our instructions a line was written with. After the instructions improve,
-- older lines stay in use until a new one replaces them.
ALTER TABLE commentary ADD COLUMN version integer NOT NULL DEFAULT 1;
