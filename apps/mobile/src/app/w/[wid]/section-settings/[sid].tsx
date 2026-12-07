import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, Platform, View } from "react-native";
import { rupeesToPaise, type ColumnType } from "@shaadi/core";
import { LoadingScreen, useToast } from "../../../../components/motion";
import {
  AmountField,
  Button,
  Card,
  Chips,
  Field,
  IconButton,
  Pill,
  Row,
  Screen,
  T,
} from "../../../../components/ui";
import { useMe } from "../../../../lib/hooks";
import {
  useAddColumn,
  useDeleteColumn,
  useDeleteSection,
  useSection,
  useUpdateSection,
} from "../../../../lib/query";
import { space, useColors } from "../../../../lib/theme";
import { COLUMN_TYPE_LABELS, PICKABLE_TYPES } from "../../../../lib/labels";

function ask(title: string, body: string, onYes: () => void) {
  if (Platform.OS === "web") {
    if (globalThis.confirm?.(`${title}\n\n${body}`)) onYes();
  } else
    Alert.alert(title, body, [
      { text: "Cancel", style: "cancel" },
      { text: "Yes", style: "destructive", onPress: onYes },
    ]);
}

export default function SectionSettings() {
  const c = useColors();
  const { sid } = useLocalSearchParams<{ sid: string }>();
  const { wid, isOwnerish } = useMe();
  const q = useSection(wid, sid);
  const update = useUpdateSection(wid, sid);
  const addCol = useAddColumn(wid, sid);
  const delCol = useDeleteColumn(wid, sid);
  const delSection = useDeleteSection(wid);
  const toast = useToast();
  const [name, setName] = useState<string | null>(null);
  const [budget, setBudget] = useState<string | null>(null);
  const [newCol, setNewCol] = useState("");
  const [newType, setNewType] = useState<ColumnType>("text");

  if (q.isLoading || !q.data) return <LoadingScreen />;
  const s = q.data;
  const err = (e: Error) => toast(e.message, "error");

  return (
    <Screen>
      <Stack.Screen options={{ title: `${s.name} settings` }} />
      <Field label="Name" value={name ?? s.name} onChangeText={setName} />
      {s.type === "expense" && s.budget !== undefined ? (
        <AmountField
          label="Budget"
          value={budget ?? (s.budget != null ? String(s.budget / 100) : "")}
          onChangeText={setBudget}
        />
      ) : null}
      <Button
        title="Save"
        disabled={name == null && budget == null}
        loading={update.isPending}
        onPress={() =>
          update.mutate(
            {
              ...(name != null && { name: name.trim() }),
              ...(budget != null && {
                budget: budget ? rupeesToPaise(budget) : null,
              }),
            },
            {
              onSuccess: () => {
                toast("Saved");
                setName(null);
                setBudget(null);
              },
              onError: err,
            },
          )
        }
      />

      <View style={{ gap: space.sm }}>
        <T v="heading">Columns</T>
        <Card style={{ gap: 10 }}>
          {s.columns.map((col) => (
            <Row key={col.id}>
              <T style={{ flex: 1 }}>{col.label}</T>
              <Pill
                text={
                  col.isSystem
                    ? "Built-in"
                    : (COLUMN_TYPE_LABELS[col.type] ?? col.type)
                }
                color={col.isSystem ? c.inkSoft : c.peacock}
                small
              />
              {!col.isSystem ? (
                <IconButton
                  icon="delete-outline"
                  label={`Delete ${col.label}`}
                  color={c.sindoor}
                  onPress={() =>
                    ask(
                      `Delete "${col.label}"?`,
                      "Its values will be hidden. A new column with the same name starts empty.",
                      () => delCol.mutate(col.id, { onError: err }),
                    )
                  }
                />
              ) : null}
            </Row>
          ))}
        </Card>
        <Card style={{ gap: 10 }}>
          <Field
            label="New column"
            value={newCol}
            onChangeText={setNewCol}
            placeholder="e.g. Advance receipt no."
          />
          <Chips
            options={PICKABLE_TYPES}
            value={newType}
            onChange={setNewType}
            labels={COLUMN_TYPE_LABELS}
          />
          <Button
            title="Add column"
            small
            kind="secondary"
            icon="plus"
            disabled={!newCol.trim()}
            loading={addCol.isPending}
            onPress={() =>
              addCol.mutate(
                {
                  label: newCol.trim(),
                  type: newType,
                  ...(newType === "select"
                    ? { options: ["Option 1", "Option 2"] }
                    : {}),
                },
                { onSuccess: () => setNewCol(""), onError: err },
              )
            }
          />
        </Card>
      </View>

      <View style={{ gap: space.sm, marginTop: space.lg }}>
        {!s.archived ? (
          <Button
            title="Archive section"
            kind="secondary"
            icon="archive-outline"
            onPress={() =>
              ask(
                `Archive ${s.name}?`,
                isOwnerish
                  ? "It will be hidden. You can restore it later."
                  : "It will be hidden. Only the owner can restore it.",
                () =>
                  update.mutate(
                    { archived: true },
                    {
                      onSuccess: () => router.navigate(`/w/${wid}/sections`),
                      onError: err,
                    },
                  ),
              )
            }
          />
        ) : isOwnerish ? (
          <Button
            title="Restore section"
            kind="secondary"
            onPress={() => update.mutate({ archived: false }, { onError: err })}
          />
        ) : null}
        {/* Default sections can only be deleted by the owner; side admins archive them */}
        {isOwnerish || !s.isDefault ? (
          <Button
            title="Delete section"
            kind="danger"
            icon="delete-outline"
            onPress={() =>
              ask(
                `Delete ${s.name}?`,
                "This removes the section for everyone.",
                () =>
                  delSection.mutate(s.id, {
                    onSuccess: () => {
                      toast(`${s.name} deleted`);
                      router.navigate(`/w/${wid}/sections`);
                    },
                    onError: err,
                  }),
              )
            }
          />
        ) : null}
      </View>
    </Screen>
  );
}
