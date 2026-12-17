import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

export const ALERT_ACTIONS = ['send_dncrp', 'approve_release', 'notify_ministry', 'dismiss'] as const;
export type AlertAction = (typeof ALERT_ACTIONS)[number];

/** What a regulator can do with each kind of alert. The first one is the recommended action. */
export const ACTIONS_BY_TYPE: Record<string, AlertAction[]> = {
  hoarding: ['send_dncrp', 'notify_ministry', 'dismiss'],
  release: ['approve_release', 'notify_ministry', 'dismiss'],
  import: ['notify_ministry', 'dismiss'],
  shortage: ['notify_ministry', 'dismiss'],
};

export class AlertActionDto {
  @ApiProperty({ enum: ALERT_ACTIONS, example: 'send_dncrp' })
  @IsIn(ALERT_ACTIONS as unknown as string[], { message: `action must be one of: ${ALERT_ACTIONS.join(', ')}` })
  action!: AlertAction;
}
