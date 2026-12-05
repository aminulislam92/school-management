-- T17.3: the transport fee a month, on a route and (by distance) on a stop
ALTER TABLE `TransportRoute` ADD COLUMN `monthlyFee` DECIMAL(10, 2) NULL;
ALTER TABLE `RouteStop` ADD COLUMN `monthlyFee` DECIMAL(10, 2) NULL;
