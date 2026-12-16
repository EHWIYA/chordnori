import { ApiError } from '@chordnori/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Alert, ScrollView, Text, TextInput, View } from 'react-native';
import { api, useAuth } from '../api';
import { useCatalog, useResetGuest, useSummary } from '../learn';
import { useNav } from '../state';
import { Button } from '../ui/Button';
import { C, ui } from '../ui/theme';
import { Stat } from './Home';

export function Me() {
  const session = useAuth((s) => s.session);
  const lessons = useCatalog().data ?? [];
  const { data: s } = useSummary();
  const reset = useResetGuest();
  const notify = useNav((st) => st.notify);
  return (
    <ScrollView contentContainerStyle={ui.screen} keyboardShouldPersistTaps="handled">
      <Text style={ui.eyebrow}>MY LEARNING</Text>
      <Text style={ui.h1} accessibilityRole="header">
        나의 학습 기록
      </Text>
      <View style={[ui.card, ui.row, { justifyContent: 'space-between' }]}>
        <Stat label="완료한 학습" value={`${s?.completed ?? 0} / ${lessons.length}`} />
        <Stat label="정답률" value={`${s?.accuracy ?? 0}%`} />
        <Stat label="퀴즈" value={`${s?.attempts ?? 0}회`} />
      </View>
      <Account />
      {!session && (
        <View style={ui.card}>
          <Text style={ui.h2}>기기 기록 관리</Text>
          <Text style={ui.muted}>
            게스트 기록은 이 기기에만 남습니다. 채점할 때만 고른 답을 서버에 보내고, 서버는 저장하지
            않습니다.
          </Text>
          <Button
            title="학습 기록 초기화"
            onPress={() =>
              Alert.alert(
                '학습 기록 초기화',
                '이 기기의 학습 기록을 모두 지울까요? 되돌릴 수 없습니다.',
                [
                  { text: '취소', style: 'cancel' },
                  {
                    text: '지우기',
                    style: 'destructive',
                    onPress: () =>
                      reset.mutate(undefined, {
                        onSuccess: () => notify('학습 기록을 초기화했습니다.'),
                      }),
                  },
                ],
              )
            }
          />
        </View>
      )}
    </ScrollView>
  );
}

function Account() {
  const session = useAuth((s) => s.session);
  const qc = useQueryClient();
  const notify = useNav((st) => st.notify);
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const after = (m: string) => {
    setPassword('');
    setError(null);
    void qc.invalidateQueries({ queryKey: ['learn'] });
    notify(m);
  };

  if (session) {
    return (
      <View style={ui.card}>
        <Text style={ui.h2}>회원 학습</Text>
        <Text style={ui.muted}>
          {session.user.email} 계정으로 학습 중입니다. 채점과 기록은 서버에 저장됩니다.
        </Text>
        <Button
          title="로그아웃"
          disabled={busy}
          onPress={async () => {
            setBusy(true);
            try {
              await api.logout();
            } finally {
              setBusy(false);
              after('로그아웃했습니다.');
            }
          }}
        />
      </View>
    );
  }

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      if (mode === 'login') await api.login(email, password);
      else await api.register(email, password);
      after(mode === 'login' ? '로그인했습니다.' : '가입하고 로그인했습니다.');
    } catch (e) {
      const f = e instanceof ApiError ? e.fieldErrors : undefined;
      setError(
        f?.length
          ? f.map((x) => x.message).join(' · ')
          : e instanceof Error
            ? e.message
            : '실패했습니다',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={ui.card}>
      <Text style={ui.h2}>{mode === 'login' ? '로그인' : '회원가입'}</Text>
      <Text style={ui.muted}>
        로그인하면 기록이 계정에 저장됩니다. 지금의 게스트 기록은 이 기기에 그대로 남습니다.
      </Text>
      <Text style={ui.label}>이메일</Text>
      <TextInput
        style={ui.input}
        accessibilityLabel="이메일"
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="username"
        value={email}
        onChangeText={setEmail}
      />
      <Text style={ui.label}>비밀번호</Text>
      <TextInput
        style={ui.input}
        accessibilityLabel="비밀번호"
        secureTextEntry
        autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
        textContentType={mode === 'login' ? 'password' : 'newPassword'}
        value={password}
        onChangeText={setPassword}
      />
      {error && (
        <Text style={{ color: C.wrong }} accessibilityLiveRegion="assertive">
          {error}
        </Text>
      )}
      <View style={ui.row}>
        <Button
          primary
          title={mode === 'login' ? '로그인' : '가입하기'}
          disabled={busy || !email || password.length < 8}
          onPress={() => void submit()}
        />
        <Button
          title={mode === 'login' ? '회원가입' : '로그인으로'}
          onPress={() => setMode(mode === 'login' ? 'register' : 'login')}
        />
      </View>
    </View>
  );
}
