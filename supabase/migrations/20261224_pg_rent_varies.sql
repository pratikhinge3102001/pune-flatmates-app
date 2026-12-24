-- =========================================================
-- PuneSettle — Allow rent = 0 ("Varies") for PG listings
-- Safe to run on existing databases.
-- =========================================================

alter table listings drop constraint if exists listings_rent_check;
alter table listings add constraint listings_rent_check check (rent >= 0);

-- Convert previously imported directory PGs that used the 8000/8000 placeholder to 0 ("Varies")
update listings
set rent = 0, deposit = 0
where listing_category = 'pg'
  and is_unclaimed = true
  and rent = 8000
  and deposit = 8000;
