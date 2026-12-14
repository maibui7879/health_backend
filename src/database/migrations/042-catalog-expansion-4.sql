-- Catalog expansion 4: common dishes, proteins, vegetables, fruits and staples.
-- Nutrition values are estimates per 100 g. Existing names are not duplicated.

INSERT INTO foods (code, food_name_vi, food_name_en, kcal_100g, protein_100g, carbs_100g, fat_100g, source, image_url, image_credit)
SELECT v.code, v.food_name_vi, v.food_name_en, v.kcal_100g, v.protein_100g, v.carbs_100g, v.fat_100g, 'estimate',
       'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9a/Ipomoea_aquatica_%282%29.JPG/960px-Ipomoea_aquatica_%282%29.JPG?utm_source=berohealth&utm_campaign=catalog',
       'Illustrative catalog image; replace with item-specific image when available'
FROM (VALUES
  ('EXP4-001','Bún chả','Vietnamese grilled pork with rice noodles',190,10,23,7),
  ('EXP4-002','Bún riêu','Vietnamese crab noodle soup',105,6,14,3),
  ('EXP4-017','Cá hấp','Steamed fish',120,23,0,3),
  ('EXP4-018','Tôm luộc','Boiled shrimp',99,24,0,1),
  ('EXP4-019','Thịt bò nạc','Lean beef',170,26,0,7),
  ('EXP4-020','Thịt heo nạc','Lean pork',170,27,0,6),
  ('EXP4-021','Ức gà','Chicken breast',165,31,0,4),
  ('EXP4-023','Đậu hũ','Firm tofu',76,8,2,5),
  ('EXP4-024','Canh rau ngót','Sweet leaf soup',35,3,5,0),
  ('EXP4-028','Cà rốt','Carrot',41,1,10,0),
  ('EXP4-029','Bắp cải','Cabbage',25,1,6,0),
  ('EXP4-030','Cải thìa','Bok choy',13,1,2,0),
  ('EXP4-033','Dưa leo','Cucumber',15,1,4,0),
  ('EXP4-034','Bí đỏ','Pumpkin',26,1,7,0),
  ('EXP4-036','Đậu que','Green beans',31,2,7,0),
  ('EXP4-037','Bắp','Sweet corn',86,3,19,1),
  ('EXP4-043','Thanh long','Dragon fruit',50,1,13,0),
  ('EXP4-046','Sữa tươi không đường','Unsweetened milk',42,3,5,1),
  ('EXP4-047','Sữa chua không đường','Plain yogurt',61,4,5,3),
  ('EXP4-049','Mì gạo khô','Dry rice noodles',364,7,80,1),
  ('EXP4-050','Bún khô','Dry rice vermicelli',360,7,80,1),
  ('EXP4-051','Đậu xanh','Mung beans',347,24,63,1),
  ('EXP4-053','Đậu đen','Black beans',341,22,62,1),
  ('EXP4-056','Hạnh nhân','Almonds',579,21,22,50),
  ('EXP4-057','Dầu ô liu','Olive oil',884,0,0,100),
  ('EXP4-059','Bột mì nguyên cám','Whole wheat flour',340,13,72,2)
) AS v(code, food_name_vi, food_name_en, kcal_100g, protein_100g, carbs_100g, fat_100g)
WHERE NOT EXISTS (
  SELECT 1 FROM foods f WHERE LOWER(TRIM(f.food_name_vi)) = LOWER(TRIM(v.food_name_vi))
);
