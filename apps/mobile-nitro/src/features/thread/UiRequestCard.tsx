import { openImagePreview } from "../files/openImagePreview.ts";
import { Pressable } from "../../ui/Pressable.tsx";
import {
  AuthOrchestrationOperateScope,
  type EnvironmentId,
  type ThreadId,
} from "@t3tools/contracts";
import { useLayoutEffect, useRef } from "react";
import { type StackNavigationProp, useNavigation } from "nitro-ui-navigation";
import { Image, Text, TextInput, type TextInputRef, View } from "nitro-ui-renderer";
import { useMessages } from "../../i18n/messages.ts";
import { openUrl } from "../../platform/native.ts";
import type { DetailRoutes } from "../../routes.ts";
import { useAssetUrl } from "../../state/assets.ts";
import { serverEnvironment, useEnvironmentScope } from "../../state/server.ts";
import { orchestrationEnvironment } from "../../state/orchestration.ts";
import {
  environmentThreadDetails,
  environmentThreadShells,
  threadEnvironment,
} from "../../state/threads.ts";
import { Button } from "../../ui/Button.tsx";
import { imageLoaderFor } from "../../ui/RemoteImage.tsx";
import { useTheme } from "../../ui/theme.ts";
import { Card } from "./RequestCards.tsx";
import { keyedControls, type Control } from "./mobileCardBlocks.ts";
import { type CardProps, useMobileCard } from "./useMobileCard.ts";

function CardImage({
  environmentId,
  control,
}: {
  environmentId: EnvironmentId;
  control: Extract<Control, { type: "image" }>;
}) {
  const theme = useTheme();
  const navigation = useNavigation<StackNavigationProp<DetailRoutes>>();
  const url = useAssetUrl(environmentId, {
    _tag: "attachment",
    attachmentId: control.attachmentId,
  });
  return (
    <View layout={{ width: "100%", gap: 4 }}>
      {url ? (
        <Pressable
          onPress={() =>
            openImagePreview(navigation, {
              environmentId,
              title: control.label,
              items: control.images.map((image) => ({
                title: image.alt,
                resource: { _tag: "attachment", attachmentId: image.attachmentId },
              })),
              initialIndex: control.images.findIndex(
                (i) => i.attachmentId === control.attachmentId,
              ),
            })
          }
        >
          <Image image={imageLoaderFor(url)} resizeMode="contain" layout={{ height: 220 }} />
        </Pressable>
      ) : null}
      <Text fontSize={14} color={theme.muted}>
        {control.label}
      </Text>
    </View>
  );
}
function Field({ control: c }: { control: Extract<Control, { type: "field" }> }) {
  const theme = useTheme();
  const input = useRef<TextInputRef>(null);
  // Nitro only reads defaultValue on mount. Keep undo and remote saves visible.
  useLayoutEffect(() => {
    input.current?.setText(c.value);
  }, [c.value]);
  return (
    <View layout={{ width: "100%", gap: 5 }}>
      {c.kind !== "document" && (
        <Text color={theme.foreground} fontWeight="medium" fontSize={14}>
          {c.label}
        </Text>
      )}
      <TextInput
        ref={input}
        multiline={c.multiline}
        defaultValue={c.value}
        onBeforeTextChange={(edit) => (c.disabled ? edit.text : edit.proposedText)}
        onTextChanged={(change) => c.change(change.text)}
        layout={{
          height: c.kind === "document" ? 280 : c.multiline ? 160 : 48,
          padding: 12,
          borderWidth: 1,
        }}
        style={{
          background: theme.inputBackground,
          borderColor: theme.inputBorder,
          cornerRadius: 14,
        }}
      />
    </View>
  );
}
function CardControl({
  environmentId,
  control: c,
}: {
  environmentId: EnvironmentId;
  control: Control;
}) {
  const theme = useTheme();
  switch (c.type) {
    case "image":
      return <CardImage environmentId={environmentId} control={c} />;
    case "text":
      return (
        <Text
          numberOfLines={c.compact ? 2 : undefined}
          fontSize={c.emphasis && !c.compact ? 16 : 14}
          lineHeight={20}
          fontWeight={c.emphasis ? "medium" : "regular"}
          color={
            c.change === "added"
              ? theme.done
              : c.change === "removed"
                ? theme.danger
                : c.emphasis
                  ? theme.foreground
                  : theme.muted
          }
          layout={c.compact ? { flex: 1 } : { width: "100%" }}
        >
          {c.label}
        </Text>
      );
    case "button":
      return (
        <Button
          label={c.selected ? `✓ ${c.label}` : c.label}
          tone={c.primary || c.selected ? "primary" : c.quiet ? "text" : "secondary"}
          disabled={c.disabled}
          onPress={c.press}
        />
      );
    case "field":
      return <Field control={c} />;
    case "link":
      return <Button tone="text" label={c.label} onPress={() => openUrl(c.label)} />;
    case "bar":
      return (
        <View layout={{ width: "100%", gap: 4 }}>
          <Text fontSize={14} color={theme.foreground}>
            {c.label}
          </Text>
          <View layout={{ height: 8 }} style={{ background: theme.subtleStrong, cornerRadius: 4 }}>
            <View
              layout={{ height: 8, width: `${c.fraction * 100}%` }}
              style={{ background: theme.primary, cornerRadius: 4 }}
            />
          </View>
        </View>
      );
  }
}
export function UiRequestCard(props: CardProps & { threadId: ThreadId }) {
  const m = useMessages();
  const canOperate = useEnvironmentScope(props.environmentId, AuthOrchestrationOperateScope);
  const rows = useMobileCard(props, serverEnvironment, m, {
    details: environmentThreadDetails,
    shells: environmentThreadShells,
    commands: threadEnvironment,
    stopWorkflow: orchestrationEnvironment.stopWorkflow,
    canOperate,
  });
  const content = rows.map((row) => (
    <View
      key={row.key}
      layout={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}
    >
      {keyedControls(row).map(({ control: c, key }) => (
        <CardControl key={key} environmentId={props.environmentId} control={c} />
      ))}
    </View>
  ));
  return (
    <View layout={{ paddingLeft: 16, paddingRight: 16, paddingBottom: 12 }}>
      {rows[0]?.key === "receipt" ? content : <Card>{content}</Card>}
    </View>
  );
}
