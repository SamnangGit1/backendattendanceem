ALTER TABLE `AttendanceEvent`
MODIFY COLUMN `scannerDeviceId` INTEGER NULL;

ALTER TABLE `AttendanceEvent`
DROP FOREIGN KEY `AttendanceEvent_scannerDeviceId_fkey`;

ALTER TABLE `AttendanceEvent`
ADD CONSTRAINT `AttendanceEvent_scannerDeviceId_fkey`
FOREIGN KEY (`scannerDeviceId`) REFERENCES `ScannerDevice`(`id`)
ON DELETE SET NULL ON UPDATE CASCADE;
