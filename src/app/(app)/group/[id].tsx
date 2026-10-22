import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, View } from 'react-native';
import { Body, Button, Card, ErrorText, Field, Screen, Title } from '../../../components/ui';
import { friendlyError } from '../../../lib/errors';
import type { Group } from '../../../lib/groups';
import { useSession } from '../../../lib/session';
import { supabase } from '../../../lib/supabase';

type Person = { member_id: string; username: string; display_name: string };

export default function GroupScreen() {
  const { profile } = useSession();
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const [group, setGroup] = useState<Group | null>(null);
  const [members, setMembers] = useState<Person[]>([]);
  const [addable, setAddable] = useState<Person[]>([]);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const isOwner = group?.owner_id === profile!.id;

  const load = useCallback(async () => {
    const [groups, memberList, addableList] = await Promise.all([
      supabase.rpc('list_groups'),
      supabase.rpc('list_group_members', { group_id: id }),
      // Empty unless you own the group.
      supabase.rpc('addable_connections', { group_id: id }),
    ]);
    const failed = groups.error ?? memberList.error ?? addableList.error;
    setError(friendlyError(failed));
    if (failed) return;
    const found = (groups.data as Group[]).find((g) => g.id === id) ?? null;
    setGroup(found);
    setName(found?.name ?? '');
    setMembers(memberList.data);
    setAddable(addableList.data);
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // Runs a group action, then reloads.
  async function act(fn: () => PromiseLike<{ error: { message: string } | null }>) {
    setError('');
    const { error } = await fn();
    if (error) setError(friendlyError(error));
    await load();
    return !error;
  }

  function confirm(title: string, message: string, action: string, onConfirm: () => void) {
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel' },
      { text: action, style: 'destructive', onPress: onConfirm },
    ]);
  }

  if (!group) {
    return (
      <Screen>
        <ErrorText>{error}</ErrorText>
      </Screen>
    );
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: group.name }} />
      {isOwner ? (
        <Card>
          <Field label="Group name" value={name} onChangeText={setName} maxLength={50} />
          <Button
            title="Rename"
            variant="secondary"
            disabled={!name.trim() || name.trim() === group.name}
            onPress={() => act(() => supabase.rpc('rename_group', { group_id: id, group_name: name }))}
          />
        </Card>
      ) : (
        <Body muted>{group.owner_name}&apos;s group. Only they can add or remove people.</Body>
      )}
      <ErrorText>{error}</ErrorText>

      <Title>{members.length} of 30 people</Title>
      {members.map((m) => (
        <Card key={m.member_id}>
          <Body>
            {m.display_name} (@{m.username})
            {m.member_id === group.owner_id ? ' · owner' : ''}
          </Body>
          {isOwner && m.member_id !== profile!.id && (
            <Row>
              <Button
                title="Remove"
                variant="secondary"
                onPress={() =>
                  act(() => supabase.rpc('remove_group_member', { group_id: id, member: m.member_id }))
                }
              />
            </Row>
          )}
        </Card>
      ))}

      {isOwner && (
        <>
          <Title>Add people</Title>
          <Body muted>You can add connections who are connected to everyone already in the group.</Body>
          {addable.length === 0 && <Body muted>Nobody to add right now.</Body>}
          {addable.map((p) => (
            <Card key={p.member_id}>
              <Body>
                {p.display_name} (@{p.username})
              </Body>
              <Row>
                <Button
                  title="Add"
                  onPress={() => act(() => supabase.rpc('add_group_member', { group_id: id, member: p.member_id }))}
                />
              </Row>
            </Card>
          ))}
        </>
      )}

      {isOwner ? (
        <Button
          title="Delete group"
          variant="secondary"
          onPress={() =>
            confirm(`Delete ${group.name}?`, 'Posts made to this group are deleted too.', 'Delete', async () => {
              if (await act(() => supabase.rpc('delete_group', { group_id: id }))) router.back();
            })
          }
        />
      ) : (
        <Button
          title="Leave group"
          variant="secondary"
          onPress={() =>
            confirm(`Leave ${group.name}?`, "You'll stop seeing posts made to it.", 'Leave', async () => {
              if (await act(() => supabase.rpc('remove_group_member', { group_id: id, member: profile!.id })))
                router.back();
            })
          }
        />
      )}
    </Screen>
  );
}

function Row({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: 'row', gap: 8 }}>{children}</View>;
}
