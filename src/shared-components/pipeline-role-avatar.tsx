import { Kanban } from "@phosphor-icons/react/ssr";
import {
  PIPELINE_ROLE_AVATAR_DIRECTORY,
  PIPELINE_ROLE_LABELS,
} from "@/lib/constants/pipelines";
import { AvatarSize } from "@/lib/enums/avatar";
import type { PipelineRole } from "@/lib/enums/pipelines";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/shadcn-components/avatar";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PipelineRoleAvatarProps = {
  role: PipelineRole;
  size: AvatarSize;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PIPELINE_ROLE_AVATAR_SIZE_CLASSES: Record<AvatarSize, string> = {
  [AvatarSize.Xs]: "size-5",
  [AvatarSize.Sm]: "size-6",
  [AvatarSize.Md]: "size-10",
  [AvatarSize.Lg]: "size-16",
  [AvatarSize.Xl]: "size-24",
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The avatars are generated assets, so a role whose file is missing falls back
// to the pipeline icon rather than a broken image.
/** The illustrated avatar for a pipeline's role, at one of the shared avatar sizes. */
export function PipelineRoleAvatar({ role, size }: PipelineRoleAvatarProps) {
  return (
    <Avatar className={PIPELINE_ROLE_AVATAR_SIZE_CLASSES[size]}>
      <AvatarImage
        src={`${PIPELINE_ROLE_AVATAR_DIRECTORY}/${role}.webp`}
        alt={PIPELINE_ROLE_LABELS[role]}
      />
      <AvatarFallback className="bg-muted text-muted-foreground">
        <Kanban className="size-1/2" aria-hidden />
      </AvatarFallback>
    </Avatar>
  );
}
