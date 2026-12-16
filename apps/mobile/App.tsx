import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StatusBar as RNStatusBar,
  Text,
  View,
} from 'react-native';
import { bootAuth, useAuth } from './src/api';
import { useCatalog } from './src/learn';
import { Home } from './src/screens/Home';
import { Me } from './src/screens/Me';
import { Practice } from './src/screens/Practice';
import { QuizSheet } from './src/screens/QuizSheet';
import { Review } from './src/screens/Review';
import { Shorts } from './src/screens/Shorts';
import { useNav } from './src/state';
import type { Tab } from './src/state';
import { Button } from './src/ui/Button';
import { C, ui } from './src/ui/theme';

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

const TABS: [Tab, string][] = [
  ['home', '홈'],
  ['shorts', '숏츠'],
  ['practice', '실습'],
  ['review', '복습'],
  ['me', '마이'],
];

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Root />
    </QueryClientProvider>
  );
}

function Root() {
  const { ready, session } = useAuth();
  const { tab, go, toast } = useNav();
  const catalog = useCatalog();
  useEffect(() => {
    void bootAuth();
  }, []);

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: C.bg,
        paddingTop: Platform.OS === 'android' ? (RNStatusBar.currentHeight ?? 24) : 48,
      }}
    >
      <View
        style={[
          ui.row,
          { justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 8 },
        ]}
      >
        <Text style={{ fontSize: 20, fontWeight: '800', color: C.ink }}>
          chordnori<Text style={{ color: C.purple }}>.</Text>
        </Text>
        <Text style={ui.muted}>{session ? '● 회원 학습' : '● 게스트 학습'}</Text>
      </View>
      <View style={{ flex: 1 }}>
        {!ready || catalog.isPending ? (
          <ActivityIndicator style={{ marginTop: 60 }} accessibilityLabel="강의를 불러오는 중" />
        ) : catalog.isError ? (
          <View style={ui.screen}>
            <Text style={ui.body}>서버에 연결할 수 없습니다.</Text>
            <Button primary title="다시 시도" onPress={() => void catalog.refetch()} />
          </View>
        ) : (
          <>
            {tab === 'home' && <Home />}
            {tab === 'shorts' && <Shorts />}
            {tab === 'practice' && <Practice />}
            {tab === 'review' && <Review />}
            {tab === 'me' && <Me />}
          </>
        )}
      </View>
      {toast && (
        <View
          accessibilityLiveRegion="polite"
          style={{
            position: 'absolute',
            bottom: 96,
            alignSelf: 'center',
            backgroundColor: C.navy,
            borderRadius: 12,
            paddingHorizontal: 16,
            paddingVertical: 10,
          }}
        >
          <Text style={{ color: '#fff' }}>{toast}</Text>
        </View>
      )}
      <View
        accessibilityRole="tablist"
        style={{
          flexDirection: 'row',
          borderTopWidth: 1,
          borderColor: C.line,
          backgroundColor: '#fff',
          paddingBottom: Platform.OS === 'ios' ? 24 : 6,
        }}
      >
        {TABS.map(([t, label]) => (
          <Pressable
            key={t}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === t }}
            onPress={() => go(t)}
            style={{ flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center' }}
          >
            <Text
              style={{
                fontWeight: tab === t ? '800' : '500',
                color: tab === t ? C.purple : C.muted,
              }}
            >
              {label}
            </Text>
          </Pressable>
        ))}
      </View>
      <QuizSheet />
      <StatusBar style="dark" />
    </View>
  );
}
