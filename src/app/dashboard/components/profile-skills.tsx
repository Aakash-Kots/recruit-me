import { ProfileSection } from "@/app/dashboard/components/profile-section";
import type { ResumeSkill } from "@/server/db/types";
import { Badge } from "@/shadcn-components/badge";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ProfileSkillsProps = {
  skills: ResumeSkill[];
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The distinct skills the candidate's resume listed, as badges. */
export function ProfileSkills({ skills }: ProfileSkillsProps) {
  return (
    <ProfileSection title="Skills">
      {skills.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {skills.map((skill) => (
            <Badge key={skill.id} variant="secondary">
              {skill.name}
            </Badge>
          ))}
        </div>
      ) : (
        <p className="text-muted-foreground text-sm">
          Skills appear here once your resume is parsed.
        </p>
      )}
    </ProfileSection>
  );
}
