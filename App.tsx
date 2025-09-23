import React, { useState, useCallback, useMemo, useEffect } from 'react';
import { AppView, User, Post, Group, Comment, DiscussionTopic } from './types';
import LoginScreen from './components/LoginScreen';
import GroupView from './components/GroupView';
import ResultsView from './components/ResultsView';
import AdminView from './components/AdminView';
import ImageModal from './components/ImageModal';
import ConfirmationModal from './components/ConfirmationModal';

const DUMMY_GROUPS_DATA: Group[] = [
  { id: 'group-1', name: 'Alpha 團隊', color: 'blue' },
  { id: 'group-2', name: 'Bravo 團隊', color: 'green' },
  { id: 'group-3', name: 'Charlie 團隊', color: 'purple' },
  { id: 'group-4', name: 'Delta 團隊', color: 'red' },
  { id: 'group-5', name: 'Echo 團隊', color: 'yellow' },
];

const DEFAULT_BOARD_ID = 'default';

interface BoardState {
  posts: Post[];
  groups: Group[];
  topic: DiscussionTopic | null;
  updatedAt: string | null;
}

type PartialBoardUpdate = Partial<Omit<BoardState, 'updatedAt'>>;

const App: React.FC = () => {
  const [view, setView] = useState<AppView>(AppView.LOGIN);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [boardState, setBoardState] = useState<BoardState>({
    posts: [],
    groups: DUMMY_GROUPS_DATA,
    topic: null,
    updatedAt: null,
  });
  const [viewingImage, setViewingImage] = useState<string | null>(null);
  const [postToDelete, setPostToDelete] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const boardId = useMemo(() => {
    if (typeof window === 'undefined') {
      return DEFAULT_BOARD_ID;
    }
    const params = new URLSearchParams(window.location.search);
    return params.get('boardId')?.trim() || DEFAULT_BOARD_ID;
  }, []);

  const buildNextState = useCallback((prev: BoardState, updates: PartialBoardUpdate): BoardState => ({
    posts: updates.posts ?? prev.posts,
    groups: updates.groups ?? prev.groups,
    topic: updates.topic ?? prev.topic,
    updatedAt: new Date().toISOString(),
  }), []);

  const normalizeBoardState = useCallback((state: Partial<BoardState>): BoardState => ({
    posts: Array.isArray(state.posts) ? state.posts : [],
    groups: Array.isArray(state.groups) && state.groups.length > 0 ? state.groups : DUMMY_GROUPS_DATA,
    topic: state.topic ?? null,
    updatedAt: state.updatedAt ?? new Date().toISOString(),
  }), []);

  const saveBoardState = useCallback(async (updates: PartialBoardUpdate): Promise<BoardState> => {
    const response = await fetch(`/api/board/${boardId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(updates),
    });

    let payload: any = null;
    try {
      payload = await response.json();
    } catch (error) {
      payload = null;
    }

    if (!response.ok) {
      const message = payload && typeof payload.error === 'string'
        ? payload.error
        : `儲存資料時發生錯誤（${response.status}）`;
      throw new Error(message);
    }

    return normalizeBoardState(payload ?? {});
  }, [boardId, normalizeBoardState]);

  const applyBoardUpdates = useCallback(async (
    updater: (prev: BoardState) => { nextState: BoardState; updates: PartialBoardUpdate } | null,
  ) => {
    let previousState: BoardState | null = null;
    let updates: PartialBoardUpdate | null = null;

    setBoardState(prev => {
      previousState = prev;
      const result = updater(prev);
      if (!result) {
        updates = null;
        return prev;
      }
      updates = result.updates;
      return result.nextState;
    });

    if (!updates) {
      return;
    }

    try {
      const savedState = await saveBoardState(updates);
      setBoardState(savedState);
      setErrorMessage(null);
    } catch (error) {
      console.error('Failed to save board state', error);
      if (previousState) {
        setBoardState(previousState);
      }
      const message = error instanceof Error ? error.message : '儲存資料時發生錯誤，請稍後再試。';
      setErrorMessage(message);
      alert(message);
    }
  }, [saveBoardState]);

  interface FetchBoardStateOptions {
    signal?: AbortSignal;
    silent?: boolean;
  }

  const fetchBoardState = useCallback(async ({ signal, silent = false }: FetchBoardStateOptions = {}) => {
    if (silent) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }

    try {
      const response = await fetch(`/api/board/${boardId}`, { signal });
      let payload: any = null;
      try {
        payload = await response.json();
      } catch (error) {
        payload = null;
      }

      if (!response.ok) {
        const message = payload && typeof payload.error === 'string'
          ? payload.error
          : `無法載入看板資料（${response.status}）`;
        throw new Error(message);
      }

      setBoardState(normalizeBoardState(payload ?? {}));
      setErrorMessage(null);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return;
      }
      console.error('Failed to fetch board state', error);
      const message = error instanceof Error ? error.message : '無法載入看板資料，請稍後再試。';
      setErrorMessage(message);
    } finally {
      if (silent) {
        setIsRefreshing(false);
      } else {
        setIsLoading(false);
      }
    }
  }, [boardId, normalizeBoardState]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchBoardState({ signal: controller.signal });
    return () => controller.abort();
  }, [fetchBoardState]);

  useEffect(() => {
    if (view === AppView.ADMIN) {
      return;
    }
    const interval = window.setInterval(() => {
      void fetchBoardState({ silent: true });
    }, 30000);
    return () => window.clearInterval(interval);
  }, [fetchBoardState, view]);

  const handleViewImage = useCallback((imageUrl: string) => {
    setViewingImage(imageUrl);
  }, []);

  const handleCloseImage = useCallback(() => {
    setViewingImage(null);
  }, []);

  const handleLogin = useCallback((name: string, groupId: string) => {
    if (name.trim() && groupId) {
      if (groupId === 'admin-access') {
        setCurrentUser({ name, groupId: 'admin' });
        setView(AppView.ADMIN);
      } else {
        setCurrentUser({ name, groupId });
        setView(AppView.GROUP);
      }
    }
  }, []);

  const handleCreatePost = useCallback((content: string, imageFile?: File) => {
    if (!currentUser) return;

    const createPost = (imageUrl?: string) => {
        const newPost: Post = {
            id: `post-${Date.now()}-${Math.random()}`,
            author: currentUser.name,
            groupId: currentUser.groupId,
            content,
            imageUrl,
            comments: [],
            votes: [],
        };
        void applyBoardUpdates(prev => {
          const updatedPosts = [newPost, ...prev.posts];
          const updates: PartialBoardUpdate = { posts: updatedPosts };
          return {
            updates,
            nextState: buildNextState(prev, updates),
          };
        });
    };

    if (imageFile) {
        const reader = new FileReader();
        reader.onloadend = () => {
            createPost(reader.result as string);
        };
        reader.readAsDataURL(imageFile);
    } else {
        createPost();
    }
  }, [applyBoardUpdates, buildNextState, currentUser]);

    const handleEditPost = useCallback((postId: string, newContent: string, newImageFile?: File | null) => {
    if (!currentUser) return;

    const updatePostState = (imageUrl?: string | null) => {
      void applyBoardUpdates(prev => {
        const ownedPost = prev.posts.find(post => post.id === postId && post.author === currentUser.name);
        if (!ownedPost) {
          return null;
        }

        const updatedPosts = prev.posts.map(post => {
          if (post.id !== postId) {
            return post;
          }
          const updatedPost = { ...post, content: newContent };
          if (typeof imageUrl !== 'undefined') {
            updatedPost.imageUrl = imageUrl === null ? undefined : imageUrl;
          }
          return updatedPost;
        });

        const updates: PartialBoardUpdate = { posts: updatedPosts };
        return {
          updates,
          nextState: buildNextState(prev, updates),
        };
      });
    };

    if (newImageFile) { // A new file is selected
      const reader = new FileReader();
      reader.onloadend = () => {
        updatePostState(reader.result as string);
      };
      reader.readAsDataURL(newImageFile);
    } else if (newImageFile === null) { // Image is explicitly removed
      updatePostState(null);
    } else { // Image is unchanged (newImageFile is undefined)
      updatePostState(); // Call with undefined, so imageUrl is not touched
    }
  }, [applyBoardUpdates, buildNextState, currentUser]);

  const handleDeletePost = useCallback((postId: string) => {
    if (!currentUser) return;
    const post = boardState.posts.find(p => p.id === postId);
    if (post && post.author === currentUser.name) {
        setPostToDelete(postId);
    }
  }, [boardState.posts, currentUser]);

  const handleConfirmDelete = useCallback(() => {
    if (!currentUser || !postToDelete) return;

    void applyBoardUpdates(prev => {
      const target = prev.posts.find(post => post.id === postToDelete);
      if (!target) {
        return null;
      }
      const updatedPosts = prev.posts.filter(post => post.id !== postToDelete);
      const updates: PartialBoardUpdate = { posts: updatedPosts };
      return {
        updates,
        nextState: buildNextState(prev, updates),
      };
    });
    setPostToDelete(null);
  }, [applyBoardUpdates, buildNextState, currentUser, postToDelete]);

  const handleCancelDelete = useCallback(() => {
      setPostToDelete(null);
  }, []);

  const handleAddComment = useCallback((postId: string, commentText: string) => {
    if (!currentUser) return;
    void applyBoardUpdates(prev => {
      const targetPost = prev.posts.find(post => post.id === postId);
      if (!targetPost) {
        return null;
      }
      const newComment: Comment = {
        id: `comment-${Date.now()}`,
        author: currentUser.name,
        text: commentText,
      };
      const updatedPosts = prev.posts.map(post =>
        post.id === postId ? { ...post, comments: [...post.comments, newComment] } : post
      );
      const updates: PartialBoardUpdate = { posts: updatedPosts };
      return {
        updates,
        nextState: buildNextState(prev, updates),
      };
    });
  }, [applyBoardUpdates, buildNextState, currentUser]);

  const handleVote = useCallback((postId: string) => {
    if (!currentUser) return;

    void applyBoardUpdates(prev => {
      const targetPost = prev.posts.find(p => p.id === postId);
      if (!targetPost) {
        return null;
      }

      const hasVoted = targetPost.votes.includes(currentUser.name);

      if (hasVoted) {
        const updatedPosts = prev.posts.map(p =>
          p.id === postId
            ? { ...p, votes: p.votes.filter(voter => voter !== currentUser.name) }
            : p
        );
        const updates: PartialBoardUpdate = { posts: updatedPosts };
        return {
          updates,
          nextState: buildNextState(prev, updates),
        };
      }

      const currentUserVoteCount = prev.posts.filter(
        p => p.groupId === currentUser.groupId && p.votes.includes(currentUser.name)
      ).length;

      if (currentUserVoteCount >= 2) {
        alert('每人最多只能投兩票。');
        return null;
      }

      const updatedPosts = prev.posts.map(p =>
        p.id === postId
          ? { ...p, votes: [...p.votes, currentUser.name] }
          : p
      );
      const updates: PartialBoardUpdate = { posts: updatedPosts };
      return {
        updates,
        nextState: buildNextState(prev, updates),
      };
    });
  }, [applyBoardUpdates, buildNextState, currentUser]);

  const handleShowResults = useCallback(() => setView(AppView.RESULTS), []);
  const handleBackToGroup = useCallback(() => setView(AppView.GROUP), []);
  const handleLogout = useCallback(() => {
    setCurrentUser(null);
    setView(AppView.LOGIN);
  }, []);

  const handleUpdateGroups = useCallback((updatedGroups: Group[]) => {
    void applyBoardUpdates(prev => {
      const updates: PartialBoardUpdate = { groups: updatedGroups };
      return {
        updates,
        nextState: buildNextState(prev, updates),
      };
    });
  }, [applyBoardUpdates, buildNextState]);

  const handleUpdateDiscussionTopic = useCallback((topic: DiscussionTopic) => {
    void applyBoardUpdates(prev => {
      const updates: PartialBoardUpdate = { topic };
      return {
        updates,
        nextState: buildNextState(prev, updates),
      };
    });
  }, [applyBoardUpdates, buildNextState]);

  const groups = boardState.groups;
  const posts = boardState.posts;
  const discussionTopic = boardState.topic;

  const currentGroup = useMemo(() =>
    groups.find(g => g.id === currentUser?.groupId),
  [groups, currentUser]);

  const currentGroupPosts = useMemo(() =>
    posts.filter(p => p.groupId === currentUser?.groupId).sort((a,b) => b.votes.length - a.votes.length),
  [posts, currentUser]);

  const userVoteCount = useMemo(() => {
    if (!currentUser) return 0;
    return posts.filter(p => p.groupId === currentUser.groupId && p.votes.includes(currentUser.name)).length;
  }, [posts, currentUser]);

  const handleManualRefresh = useCallback(() => {
    void fetchBoardState({ silent: true });
  }, [fetchBoardState]);

  const formattedUpdatedAt = useMemo(() => {
    if (!boardState.updatedAt) {
      return null;
    }
    try {
      return new Date(boardState.updatedAt).toLocaleString();
    } catch (error) {
      return boardState.updatedAt;
    }
  }, [boardState.updatedAt]);

  const renderContent = () => {
    switch (view) {
      case AppView.ADMIN:
        return (
          <AdminView
            initialGroups={groups}
            initialTopic={discussionTopic}
            onUpdateGroups={handleUpdateGroups}
            onUpdateTopic={handleUpdateDiscussionTopic}
            onLogout={handleLogout}
          />
        );
      case AppView.GROUP:
        if (currentUser && currentGroup) {
          return (
            <GroupView
              user={currentUser}
              group={currentGroup}
              posts={currentGroupPosts}
              onCreatePost={handleCreatePost}
              onEditPost={handleEditPost}
              onDeletePost={handleDeletePost}
              onAddComment={handleAddComment}
              onVote={handleVote}
              onShowResults={handleShowResults}
              onLogout={handleLogout}
              onViewImage={handleViewImage}
              discussionTopic={discussionTopic}
              userVoteCount={userVoteCount}
            />
          );
        }
        // Fallback to login if something is wrong
        setView(AppView.LOGIN);
        return null;
      case AppView.RESULTS:
        return (
          <ResultsView
            posts={posts}
            groups={groups}
            onBack={handleBackToGroup}
            onViewImage={handleViewImage}
          />
        );
      case AppView.LOGIN:
      default:
        return <LoginScreen onLogin={handleLogin} groups={groups} />;
    }
  };

  return (
    <div className="min-h-screen font-sans text-slate-800">
      {errorMessage && (
        <div className="bg-red-100 text-red-700 px-4 py-2 text-sm flex items-center justify-between">
          <span>{errorMessage}</span>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="ml-4 rounded bg-red-200 px-2 py-1 text-xs font-semibold text-red-800 hover:bg-red-300"
          >
            關閉
          </button>
        </div>
      )}
      <main>{renderContent()}</main>
      {viewingImage && <ImageModal imageUrl={viewingImage} onClose={handleCloseImage} />}
      <ConfirmationModal
        isOpen={postToDelete !== null}
        onClose={handleCancelDelete}
        onConfirm={handleConfirmDelete}
        title="確定要刪除這則點子嗎？"
        message="此操作無法復原。"
      />
      <button
        type="button"
        onClick={handleManualRefresh}
        disabled={isRefreshing}
        className="fixed bottom-4 right-4 rounded-full bg-sky-600 px-4 py-2 text-sm font-semibold text-white shadow-lg transition hover:bg-sky-700 disabled:bg-slate-400"
        title={formattedUpdatedAt ? `最後更新：${formattedUpdatedAt}` : undefined}
      >
        {isRefreshing ? '同步中…' : '重新整理'}
      </button>
      {isLoading && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-white/70 text-slate-700">
          載入看板資料中…
        </div>
      )}
    </div>
  );
};

export default App;
