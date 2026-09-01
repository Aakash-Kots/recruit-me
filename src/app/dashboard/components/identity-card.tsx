import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shadcn-components/card";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type IdentityCardProps = {
  name: string;
  email: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Who the current session belongs to. */
export function IdentityCard({ name, email }: IdentityCardProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{name}</CardTitle>
        <CardDescription>{email}</CardDescription>
      </CardHeader>
    </Card>
  );
}
