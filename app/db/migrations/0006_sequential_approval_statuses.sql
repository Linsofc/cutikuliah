UPDATE `leave_requests`
SET `status` = 'MENUNGGU_PERSETUJUAN_FAKULTAS', `current_step` = 'Menunggu persetujuan Fakultas'
WHERE `status` = 'MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS'
  AND EXISTS (
    SELECT 1 FROM `approvals`
    WHERE `approvals`.`request_id` = `leave_requests`.`id`
      AND `approvals`.`attempt_no` = `leave_requests`.`attempt`
      AND `approvals`.`tahap` = 'kaprodi'
      AND `approvals`.`keputusan` = 'disetujui'
  )
  AND NOT EXISTS (
    SELECT 1 FROM `approvals`
    WHERE `approvals`.`request_id` = `leave_requests`.`id`
      AND `approvals`.`attempt_no` = `leave_requests`.`attempt`
      AND `approvals`.`tahap` = 'fakultas'
  );--> statement-breakpoint
UPDATE `leave_requests`
SET `status` = 'MENUNGGU_PERSETUJUAN_KAPRODI', `current_step` = 'Menunggu persetujuan Kaprodi'
WHERE `status` = 'MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS'
  AND EXISTS (
    SELECT 1 FROM `approvals`
    WHERE `approvals`.`request_id` = `leave_requests`.`id`
      AND `approvals`.`attempt_no` = `leave_requests`.`attempt`
      AND `approvals`.`tahap` = 'fakultas'
      AND `approvals`.`keputusan` = 'disetujui'
  )
  AND NOT EXISTS (
    SELECT 1 FROM `approvals`
    WHERE `approvals`.`request_id` = `leave_requests`.`id`
      AND `approvals`.`attempt_no` = `leave_requests`.`attempt`
      AND `approvals`.`tahap` = 'kaprodi'
  );
