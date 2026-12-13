-- =====================================================================
-- BazaarPulse database · seed/01_reference_data.sql  Owner: Person B
-- Reference rows the app needs to start: 8 divisions, 64 districts,
-- 3 commodities and their main import sources.
-- Commodity demand and fair-price numbers match the prototype's
-- sample data and are planning estimates, not official figures.
-- =====================================================================

INSERT INTO divisions (division_id, name_en, name_bn) VALUES
 (1, 'Dhaka',      'ঢাকা'),
 (2, 'Chattogram', 'চট্টগ্রাম'),
 (3, 'Rajshahi',   'রাজশাহী'),
 (4, 'Khulna',     'খুলনা'),
 (5, 'Barishal',   'বরিশাল'),
 (6, 'Sylhet',     'সিলেট'),
 (7, 'Rangpur',    'রংপুর'),
 (8, 'Mymensingh', 'ময়মনসিংহ');

INSERT INTO districts (district_id, name_en, division_id) VALUES
 -- Dhaka (13)
 (1,'Dhaka',1),(2,'Gazipur',1),(3,'Narayanganj',1),(4,'Narsingdi',1),(5,'Manikganj',1),
 (6,'Munshiganj',1),(7,'Tangail',1),(8,'Kishoreganj',1),(9,'Faridpur',1),(10,'Gopalganj',1),
 (11,'Madaripur',1),(12,'Rajbari',1),(13,'Shariatpur',1),
 -- Chattogram (11)
 (14,'Chattogram',2),(15,'Cox''s Bazar',2),(16,'Rangamati',2),(17,'Bandarban',2),(18,'Khagrachhari',2),
 (19,'Feni',2),(20,'Noakhali',2),(21,'Lakshmipur',2),(22,'Cumilla',2),(23,'Chandpur',2),(24,'Brahmanbaria',2),
 -- Rajshahi (8)
 (25,'Rajshahi',3),(26,'Natore',3),(27,'Naogaon',3),(28,'Chapai Nawabganj',3),(29,'Pabna',3),
 (30,'Sirajganj',3),(31,'Bogura',3),(32,'Joypurhat',3),
 -- Khulna (10)
 (33,'Khulna',4),(34,'Bagerhat',4),(35,'Satkhira',4),(36,'Jashore',4),(37,'Jhenaidah',4),
 (38,'Magura',4),(39,'Narail',4),(40,'Kushtia',4),(41,'Chuadanga',4),(42,'Meherpur',4),
 -- Barishal (6)
 (43,'Barishal',5),(44,'Bhola',5),(45,'Patuakhali',5),(46,'Pirojpur',5),(47,'Jhalokathi',5),(48,'Barguna',5),
 -- Sylhet (4)
 (49,'Sylhet',6),(50,'Moulvibazar',6),(51,'Habiganj',6),(52,'Sunamganj',6),
 -- Rangpur (8)
 (53,'Rangpur',7),(54,'Dinajpur',7),(55,'Thakurgaon',7),(56,'Panchagarh',7),(57,'Nilphamari',7),
 (58,'Lalmonirhat',7),(59,'Kurigram',7),(60,'Gaibandha',7),
 -- Mymensingh (4)
 (61,'Mymensingh',8),(62,'Jamalpur',8),(63,'Netrokona',8),(64,'Sherpur',8);

INSERT INTO commodities
 (commodity_id, name_en, name_bn, price_unit, daily_demand_t, shelf_life_days, fair_price_min, fair_price_max) VALUES
 ('onion', 'Onion',      'পেঁয়াজ',  'kg',    9860, 180,  60,  75),
 ('oil',   'Edible oil', 'ভোজ্যতেল', 'litre', 6300, 365, 185, 195),
 ('sugar', 'Sugar',      'চিনি',    'kg',    5480, 730, 120, 130);

INSERT INTO commodity_import_sources (commodity_id, country) VALUES
 ('onion','India'),('onion','China'),('onion','Pakistan'),
 ('oil','Indonesia'),('oil','Malaysia'),('oil','Brazil'),('oil','Argentina'),
 ('sugar','Brazil'),('sugar','India'),('sugar','Thailand');
