import { useState } from "react";
import { FilePreviewModal, type FilePreviewSource } from "../../components/ui/FilePreviewModal";
import {
  AuthOrchestrationOperateScope,
  type EnvironmentId,
  type ThreadId,
} from "@t3tools/contracts";
import { Image } from "expo-image";
import { useMessages } from "gt-react-native";
import { Pressable, View } from "react-native";
import { AppText as Text, AppTextInput } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { assetImageSource } from "../../lib/assetImageSource";
import { tryOpenExternalUrl } from "../../lib/openExternalUrl";
import { useAssetUrl } from "../../state/assets";
import { useEnvironmentScope } from "../../state/session";
import { serverEnvironment } from "../../state/server";
import { orchestrationEnvironment } from "../../state/orchestration";
import {
  environmentThreadDetails,
  environmentThreadShells,
  threadEnvironment,
} from "../../state/threads";
import {
  type CardProps,
  useMobileCard,
} from "../../../../mobile-nitro/src/features/thread/useMobileCard";
import {
  keyedControls,
  type Control,
} from "../../../../mobile-nitro/src/features/thread/mobileCardBlocks";

function CardImage({
  environmentId,
  control,
}: {
  environmentId: EnvironmentId;
  control: Extract<Control, { type: "image" }>;
}) {
  const [preview, setPreview] = useState<FilePreviewSource | null>(null);
  const resource = { _tag: "attachment", attachmentId: control.attachmentId } as const;
  const url = useAssetUrl(environmentId, resource);
  return (
    <View className="w-full gap-1">
      {url ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={control.label}
          onPress={() =>
            setPreview({
              kind: "image",
              name: control.label,
              environmentId,
              resource,
              gallery: control.images.map((i) => ({
                kind: "image",
                name: i.alt,
                environmentId,
                resource: { _tag: "attachment", attachmentId: i.attachmentId },
              })),
            })
          }
        >
          <Image
            source={assetImageSource(environmentId, resource, url)}
            contentFit="contain"
            style={{ width: "100%", height: 220 }}
            accessibilityLabel={control.label}
          />
        </Pressable>
      ) : null}
      <FilePreviewModal source={preview} onRequestClose={() => setPreview(null)} />
      <Text className="text-sm text-foreground-muted">{control.label}</Text>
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
  switch (c.type) {
    case "image":
      return <CardImage environmentId={environmentId} control={c} />;
    case "text":
      return (
        <Text
          selectable
          numberOfLines={c.compact ? 2 : undefined}
          className={
            c.compact
              ? "min-w-0 flex-1 text-sm text-foreground-muted"
              : c.change === "added"
                ? "w-full text-sm text-primary-text"
                : c.change === "removed"
                  ? "w-full text-sm text-danger-foreground"
                  : c.emphasis
                    ? "w-full font-t3-medium text-base"
                    : "w-full text-sm leading-5 text-foreground-muted"
          }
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
      return (
        <View className="w-full gap-1">
          {c.kind !== "document" && <Text className="text-sm font-t3-medium">{c.label}</Text>}
          <AppTextInput
            accessibilityLabel={c.label}
            textAlignVertical={c.multiline ? "top" : undefined}
            className={
              c.kind === "document"
                ? "min-h-64 max-h-96 text-base leading-6"
                : c.multiline
                  ? "min-h-32 max-h-80"
                  : undefined
            }
            multiline={c.multiline}
            editable={!c.disabled}
            autoCapitalize={c.kind === "email" ? "none" : "sentences"}
            keyboardType={
              c.kind === "email"
                ? "email-address"
                : c.kind === "number"
                  ? "numbers-and-punctuation"
                  : "default"
            }
            value={c.value}
            onChangeText={c.change}
          />
        </View>
      );
    case "link":
      return (
        <Pressable
          accessibilityRole="link"
          onPress={() => void tryOpenExternalUrl(c.label)}
          className="min-h-11 justify-center"
        >
          <Text className="text-sm text-primary-text underline">{c.label}</Text>
        </Pressable>
      );
    case "bar":
      return (
        <View className="w-full gap-1">
          <Text className="text-sm">{c.label}</Text>
          <View className="h-2 rounded-full bg-subtle-strong">
            <View
              className="h-2 rounded-full bg-primary"
              style={{ width: `${c.fraction * 100}%` }}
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
  return (
    <View
      className={
        rows[0]?.key === "receipt"
          ? "mb-3 gap-1"
          : "mb-3 gap-3 rounded-[20px] border border-border bg-card-alt p-4"
      }
    >
      {rows.map((row) => (
        <View key={row.key} className="flex-row flex-wrap items-center gap-2">
          {keyedControls(row).map(({ control: c, key }) => (
            <CardControl key={key} environmentId={props.environmentId} control={c} />
          ))}
        </View>
      ))}
    </View>
  );
}
