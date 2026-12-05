UPDATE `WorkSession`
SET `checkOutClosesAt` = '18:59:00'
WHERE `endTime` = '17:00:00'
  AND `checkOutClosesAt` = '23:59:00';
