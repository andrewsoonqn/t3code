import { SHOW_UI_DRAFT_MAX_LENGTH } from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { XIcon } from "lucide-react";
import { Button } from "../../ui/button";
import { Textarea } from "../../ui/textarea";
export function Note({
  comment,
  resolved,
  readOnly,
  edit,
  remove,
}: {
  comment: string;
  resolved: boolean;
  readOnly: boolean;
  edit: (patch: { comment?: string; resolved?: boolean }) => void;
  remove: () => void;
}) {
  const gt = useGT();
  return (
    <div className="flex flex-wrap items-center gap-1">
      <div className="min-w-32 flex-1">
        <Textarea
          size="sm"
          rows={1}
          aria-label={gt`Comment`}
          required
          aria-invalid={!comment.trim()}
          placeholder={gt`Add comment`}
          maxLength={SHOW_UI_DRAFT_MAX_LENGTH}
          readOnly={readOnly}
          value={comment}
          onChange={(e) => edit({ comment: e.target.value })}
        />
      </div>
      {readOnly ? (
        resolved && <T>Resolved</T>
      ) : (
        <>
          <Button size="compact" variant="ghost" onClick={() => edit({ resolved: !resolved })}>
            {resolved ? <T>Reopen</T> : <T>Resolve</T>}
          </Button>
          <Button
            size="icon-xs"
            variant="ghost-destructive"
            aria-label={gt`Remove annotation`}
            onClick={remove}
          >
            <XIcon />
          </Button>
        </>
      )}
    </div>
  );
}
