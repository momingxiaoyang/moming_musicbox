(() => {
  'use strict';

  // -------------------------------------------------------------------------
  // State
  // -------------------------------------------------------------------------
  const state = {
    sources: [],
    selectedSources: new Set(['QQMusicClient']),
    settings: {
      default_source: 'QQMusicClient',
      auto_load_more: true,
      auto_load_dwell_ms: 1500,
      play_quality: 'fast',
      immersive_change_mode: 'intra', // 'intra' | 'inter' | 'locked'
      locked_effect: 'curl_flow',
      immersive_bg_mode: 'auto',
      enabled_effects: [
        'curl_flow', 'kawarp_aurora', 'solar_rays', 'jade_firefly', 'silk_velvet',
        'stellar_nebula', 'sakura_prism', 'noir_rain', 'aurora_curtain', 'star_warp',
        'meteor_shower', 'water_caustics', 'prism_kaleido', 'cyber_matrix', 'golden_sparks',
        'snow_aurora', 'vanta_waves', 'ink_nebula',
        'sunset_horizon', 'biolum_plankton', 'spiro_mandala', 'dna_helix', 'lantern_float',
        'rainbow_prism', 'voronoi_glass', 'pendulum_wave', 'warp_tunnel', 'firefly_forest',
        'sand_dunes', 'cosmic_spiral', 'moonlight_lake', 'neon_grid', 'bubble_bokeh',
        'bamboo_mist', 'magnetic_field', 'laser_harps', 'crystal_snow', 'autumn_leaves',
        'lava_metaballs', 'stained_cathedral', 'watercolor_garden', 'lorenz_attractor',
        'lissajous_ribbon', 'fjord_twilight', 'cyber_rain_city', 'black_hole_lens',
        'zen_ripples', 'silk_curtain', 'starlight_constellation', 'mirror_lotus',
        'sonar_ocean', 'dandelion_breeze', 'horizon_grid_sunset', 'tidal_glass',
      ],
    },
    fxFilter: 'all',
    searchResults: [],
    searchSeenUids: new Set(),
    searchKeyword: '',
    searchPage: 1,
    searchHasMore: false,
    searchLoadingMore: false,
    searchActive: false,
    searchSingerHint: null,
    searchEs: null,
    searchRenderRaf: null,
    autoLoadObservers: {
      search: null,
      picker: null,
      singer: null,
    },

    favPicker: {
      artistId: null,
      artist: null,
      tab: 'curated', // 'curated' | 'pick'
      songs: [],
      seenUids: new Set(),
      page: 1,
      hasMore: false,
      loadingMore: false,
      active: false,
      es: null,
      raf: null,
      curated: [],
      renderFn: null,
    },

    playlists: [],
    playlistSort: 'custom', // 'custom' | 'name_asc' | 'count_desc'
    activePlaylistId: null,

    favoriteArtists: [],
    favArtistSort: 'custom', // 'custom' | 'name_asc' | 'count_desc'
    activeFavArtistId: null,

    markers: {
      likedPlaylistId: 1,
      likedUids: new Set(),
      likedSongKeys: new Set(),
      favArtistTrackUids: new Set(),
      favArtistSongKeys: new Set(),
    },
    tableSorts: {}, // listId -> { key, dir }
    tableFilters: {}, // listId -> query string
    activeView: 'search',
    navHistory: [],
    lastCommittedNav: { view: 'search', playlistId: null, favArtistId: null, artistStep: 'list' },

    localTracks: [],
    downloads: new Map(), // download_id -> record
    activeDownloadUids: new Set(),
    activeDragScroller: null,
    dlPollTimer: null,

    queue: [],
    currentIndex: -1,
    playMode: 'loop', // 'loop' | 'single' | 'shuffle'
    isSeeking: false,
    lastVolume: 0.85,

    parsedLyrics: [], // [{ time: number, text: string }]
    plainLyrics: [],
    activeLyricIdx: -1,
    immersiveMode: localStorage.getItem('musicbox_immersive') !== 'false',
    isFullscreen: false,

    // Artist explorer state
    artistExplorer: {
      singers: [],
      selectedSinger: null,
      albums: [],
      albumSort: 'default', // 'default' | 'date_desc' | 'date_asc' | 'name_asc'
      songs: [],
      songsPage: 1,
      songsHasMore: false,
      songsLoadingMore: false,
      selectedAlbum: null,
      tab: 'albums', // 'albums' | 'songs' | 'album_detail'
      albumFilter: '',
      artistFilter: '',
    },
  };

  // -------------------------------------------------------------------------
  // DOM helpers
  // -------------------------------------------------------------------------
  const $ = (id) => document.getElementById(id);
  const audio = $('audio-player');

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function formatBytes(bytes) {
    const b = Number(bytes) || 0;
    if (b <= 0) return '0 MB';
    return `${(b / (1024 * 1024)).toFixed(2)} MB`;
  }

  function toast(msg) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    $('toast-container').appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }

  async function apiJson(url, opts = {}) {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
      ...opts,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `请求失败 (${res.status})`);
    return data;
  }

  // -------------------------------------------------------------------------
  // Navigation & Views
  // -------------------------------------------------------------------------
  const VIEW_LABELS = {
    search: '搜索与下载',
    artists: '歌手与专辑',
    favorites: '收藏歌手',
    playlist: '歌单',
    local: '本地音乐',
    downloads: '下载任务',
    effects: '沉浸视效',
    preferences: '偏好设置',
  };

  function getArtistStep() {
    if (state.artistExplorer.selectedAlbum) return 'album';
    if (state.artistExplorer.selectedSinger) return 'singer';
    return 'list';
  }

  function snapshotMatches(a, b) {
    if (!a || !b) return false;
    return (
      a.view === b.view &&
      (a.playlistId || null) === (b.playlistId || null) &&
      (a.favArtistId || null) === (b.favArtistId || null) &&
      (a.artistStep || 'list') === (b.artistStep || 'list')
    );
  }

  function getBackTargetInfo() {
    const v = state.activeView;
    if (v === 'artists') {
      if (state.artistExplorer.selectedAlbum && state.artistExplorer.selectedSinger) {
        return { can: true, label: '返回歌手专辑' };
      }
      if (state.artistExplorer.selectedSinger && state.artistExplorer.singers.length) {
        return { can: true, label: '返回歌手列表' };
      }
    }
    if (v === 'favorites' && state.activeFavArtistId) {
      return { can: true, label: '返回收藏歌手' };
    }
    if (state.navHistory.length > 0) {
      const prev = state.navHistory[state.navHistory.length - 1];
      const lbl =
        prev.view === 'playlist' && prev.playlistId === (state.markers.likedPlaylistId || 1)
          ? '我的喜好'
          : VIEW_LABELS[prev.view] || '上一界面';
      return { can: true, label: `返回 · ${lbl}` };
    }
    return { can: false, label: '返回' };
  }

  function canNavigateBack() {
    return getBackTargetInfo().can;
  }

  function updateBackButtonUI() {
    const btn = $('btn-global-back');
    if (!btn) return;
    const info = getBackTargetInfo();
    btn.classList.toggle('hidden', !info.can);
    const txt = btn.querySelector('.back-text');
    if (txt) txt.textContent = info.label;
  }

  function createDetailBackBar(fallbackLabel = '返回上一界面', onBack = null) {
    const bar = document.createElement('div');
    bar.className = 'detail-back-bar';
    const info = getBackTargetInfo();
    const label = info.can ? info.label : fallbackLabel;
    bar.innerHTML = `
      <button type="button" class="detail-back-btn" title="返回上一界面 (Esc)">
        <span>←</span>
        <span>${escapeHtml(label)}</span>
        <kbd class="back-kbd">Esc</kbd>
      </button>
    `;
    bar.querySelector('.detail-back-btn').addEventListener('click', () => {
      if (onBack) onBack();
      else navigateBack();
    });
    return bar;
  }

  function commitNavState() {
    state.lastCommittedNav = {
      view: state.activeView,
      playlistId: state.activeView === 'playlist' ? state.activePlaylistId : null,
      favArtistId: state.activeView === 'favorites' ? state.activeFavArtistId : null,
      artistStep: state.activeView === 'artists' ? getArtistStep() : 'list',
    };
    updateBackButtonUI();
  }

  async function navigateBack() {
    if (state.activeView === 'artists') {
      if (state.artistExplorer.selectedAlbum) {
        state.artistExplorer.selectedAlbum = null;
        if (state.artistExplorer.selectedSinger) {
          renderSingerDetail();
          commitNavState();
          return;
        }
      } else if (state.artistExplorer.selectedSinger) {
        state.artistExplorer.selectedSinger = null;
        if (state.artistExplorer.singers.length) {
          renderArtistSearchResults();
          commitNavState();
          return;
        }
      }
    }

    if (state.activeView === 'favorites' && state.activeFavArtistId) {
      stopFavPickerStream();
      state.activeFavArtistId = null;
      renderFavoriteArtistsHome();
      commitNavState();
      return;
    }

    if (!state.navHistory.length) {
      updateBackButtonUI();
      return;
    }

    const prev = state.navHistory.pop();
    if (prev.view === 'playlist' && prev.playlistId) {
      await openPlaylistView(prev.playlistId, { fromBack: true });
      return;
    }
    if (prev.view === 'favorites') {
      if (prev.favArtistId) {
        await openFavoriteArtistDetail(prev.favArtistId, false, false, { fromBack: true });
      } else {
        stopFavPickerStream();
        state.activeFavArtistId = null;
        switchView('favorites', { fromBack: true });
      }
      return;
    }
    if (prev.view === 'artists') {
      if (prev.artistStep === 'singer' && state.artistExplorer.selectedSinger) {
        state.artistExplorer.selectedAlbum = null;
        switchView('artists', { fromBack: true });
        renderSingerDetail();
      } else if (prev.artistStep === 'list' && state.artistExplorer.singers.length) {
        state.artistExplorer.selectedAlbum = null;
        state.artistExplorer.selectedSinger = null;
        switchView('artists', { fromBack: true });
        renderArtistSearchResults();
      } else {
        switchView('artists', { fromBack: true });
      }
      return;
    }
    switchView(prev.view, { fromBack: true });
  }

  function switchView(viewName, opts = {}) {
    const nextSnap = {
      view: viewName,
      playlistId: viewName === 'playlist' ? state.activePlaylistId : null,
      favArtistId: viewName === 'favorites' ? state.activeFavArtistId : null,
      artistStep: viewName === 'artists' ? getArtistStep() : 'list',
    };
    if (!opts.fromBack && state.lastCommittedNav && !snapshotMatches(state.lastCommittedNav, nextSnap)) {
      const top = state.navHistory[state.navHistory.length - 1];
      if (!snapshotMatches(top, state.lastCommittedNav)) {
        state.navHistory.push({ ...state.lastCommittedNav });
        if (state.navHistory.length > 25) state.navHistory.shift();
      }
    }
    state.activeView = viewName;

    document.querySelectorAll('.nav-item').forEach((btn) => {
      if (btn.id === 'nav-my-likes') {
        btn.classList.toggle(
          'active',
          viewName === 'playlist' && state.activePlaylistId === (state.markers.likedPlaylistId || 1)
        );
      } else {
        btn.classList.toggle('active', btn.dataset.view === viewName);
      }
    });
    if (viewName !== 'playlist') {
      document.querySelectorAll('.playlist-nav-item').forEach((b) => b.classList.remove('active'));
    }
    document.querySelectorAll('.view').forEach((sec) => {
      sec.classList.toggle('active', sec.id === `view-${viewName}`);
    });
    if (viewName === 'local') loadLocalTracks();
    if (viewName === 'downloads') loadDownloads();
    if (viewName === 'favorites' && !opts.skipFavReload) loadFavoriteArtists();
    if (viewName === 'effects') renderEffectsStudioUI();
    if (viewName === 'preferences') renderPreferencesUI();
    commitNavState();
  }

  if ($('btn-global-back')) {
    $('btn-global-back').addEventListener('click', navigateBack);
  }

  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.view === 'favorites') state.activeFavArtistId = null;
      switchView(btn.dataset.view);
    });
  });

  // -------------------------------------------------------------------------
  // Sources (default QQMusicClient)
  // -------------------------------------------------------------------------
  async function loadSources() {
    const list = await apiJson('/api/sources');
    state.sources = list;
    const defaults = list.filter((s) => s.default).map((s) => s.id);
    if (defaults.length) {
      state.selectedSources = new Set(defaults);
    }
    renderSourceChips();
  }

  function renderSourceChips() {
    const wrap = $('source-chips');
    wrap.innerHTML = '';
    state.sources.forEach((src) => {
      const btn = document.createElement('button');
      btn.className = `source-chip ${state.selectedSources.has(src.id) ? 'active' : ''}`;
      btn.innerHTML = `${escapeHtml(src.label)}${src.default ? '<span class="default-dot">●默认</span>' : ''}`;
      btn.title = src.default ? '当前默认音源' : '点击切换选中/取消';
      btn.addEventListener('click', () => {
        if (state.selectedSources.has(src.id)) {
          if (state.selectedSources.size > 1) state.selectedSources.delete(src.id);
          else toast('至少保留一个搜索/下载源');
        } else {
          state.selectedSources.add(src.id);
        }
        renderSourceChips();
      });
      wrap.appendChild(btn);
    });
  }

  $('btn-set-default-source').addEventListener('click', async () => {
    const first = Array.from(state.selectedSources)[0] || 'QQMusicClient';
    try {
      const res = await apiJson('/api/settings/default-source', {
        method: 'POST',
        body: JSON.stringify({ source: first }),
      });
      state.sources = res.sources;
      state.settings.default_source = first;
      renderSourceChips();
      renderPreferencesUI();
      const label = state.sources.find((s) => s.id === first)?.label || first;
      toast(`已将「${label}」设为默认下载与搜索源`);
    } catch (err) {
      toast(err.message);
    }
  });

  // -------------------------------------------------------------------------
  // Streaming Search (SSE + Pagination)
  // -------------------------------------------------------------------------
  function startSearch(keyword, append = false) {
    const q = (keyword || '').trim();
    if (!q) {
      toast('请输入歌曲、歌手或专辑名称');
      return;
    }
    switchView('search');
    if (state.searchEs) {
      state.searchEs.close();
      state.searchEs = null;
    }
    if (!append) {
      state.searchResults = [];
      state.searchSeenUids = new Set();
      state.searchKeyword = q;
      state.searchPage = 1;
      state.searchHasMore = false;
      state.searchLoadingMore = false;
      state.searchSingerHint = null;
      delete state.tableFilters['search_results'];
    } else {
      state.searchPage += 1;
      state.searchLoadingMore = true;
    }
    state.searchActive = true;
    $('global-search-btn').textContent = '搜索中...';

    const srcLabels = Array.from(state.selectedSources)
      .map((id) => state.sources.find((s) => s.id === id)?.label || id)
      .join('、');
    $('search-status-text').innerHTML = append
      ? `正在加载 "${escapeHtml(q)}" 第 ${state.searchPage} 页...`
      : `正在从「${escapeHtml(srcLabels)}」检索 "${escapeHtml(q)}" ...`;

    const sourcesParam = encodeURIComponent(Array.from(state.selectedSources).join(','));
    const es = new EventSource(
      `/api/search?q=${encodeURIComponent(q)}&sources=${sourcesParam}&page=${state.searchPage}`
    );
    state.searchEs = es;
    renderSearchResults();

    es.addEventListener('singer_hint', (ev) => {
      state.searchSingerHint = JSON.parse(ev.data);
      scheduleRenderSearchResults();
    });

    es.addEventListener('result', (ev) => {
      const track = JSON.parse(ev.data);
      if (!state.searchSeenUids.has(track.track_uid)) {
        state.searchSeenUids.add(track.track_uid);
        state.searchResults.push(track);
      }
      scheduleRenderSearchResults();
    });

    es.addEventListener('source_error', (ev) => {
      const info = JSON.parse(ev.data);
      toast(`${info.source} 搜索异常: ${info.message}`);
    });

    es.addEventListener('done', (ev) => {
      const info = JSON.parse(ev.data);
      state.searchHasMore = Boolean(info.has_more);
      state.searchLoadingMore = false;
      state.searchActive = false;
      $('global-search-btn').textContent = '搜索';
      $('search-status-text').textContent = `搜索 "${q}" 完成，当前共展示 ${state.searchResults.length} 首曲目`;
      es.close();
      state.searchEs = null;
      renderSearchResults();
      if (!append && state.searchResults.length > 0 && !state.searchResults[0].is_downloaded) {
        apiJson('/api/tracks/prefetch', {
          method: 'POST',
          body: JSON.stringify({ track_uid: state.searchResults[0].track_uid }),
        }).catch(() => {});
      }
    });

    es.onerror = () => {
      state.searchLoadingMore = false;
      state.searchActive = false;
      $('global-search-btn').textContent = '搜索';
      if (state.searchEs) {
        state.searchEs.close();
        state.searchEs = null;
      }
      if (!state.searchResults.length) {
        $('search-status-text').textContent = `未找到与 "${q}" 相关的曲目，可尝试切换音源重试`;
      }
      renderSearchResults();
    };
  }

  $('global-search-btn').addEventListener('click', () => startSearch($('global-search-input').value, false));
  $('global-search-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') startSearch($('global-search-input').value, false);
  });
  document.querySelectorAll('#quick-search-tags .chip-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      $('global-search-input').value = btn.dataset.q;
      startSearch(btn.dataset.q, false);
    });
  });

  function renderWaveLoader(text) {
    return `
      <div class="wave-loader">
        <div class="wave-bars"><span></span><span></span><span></span><span></span><span></span></div>
        <span>${escapeHtml(text)}</span>
      </div>
    `;
  }

  function renderSearchSkeleton(text = '正在检索曲库与音源，请稍候...') {
    const rows = Array.from({ length: 6 })
      .map(
        (_, i) => `
      <div class="skeleton-row">
        <div class="skeleton-box"></div>
        <div class="skeleton-lines">
          <div class="skeleton-line" style="width:${34 + (i % 3) * 14}%"></div>
          <div class="skeleton-line" style="width:${20 + (i % 2) * 12}%"></div>
        </div>
      </div>`
      )
      .join('');
    return `
      <div class="search-loading-stage">
        <div class="search-loading-banner">${renderWaveLoader(text)}</div>
        <div class="skeleton-list">${rows}</div>
      </div>
    `;
  }

  function scheduleRenderSearchResults() {
    if (state.searchRenderRaf) return;
    state.searchRenderRaf = requestAnimationFrame(() => {
      state.searchRenderRaf = null;
      renderSearchResults();
    });
  }

  function renderSearchResults() {
    const container = $('search-results-container');
    if (!state.searchResults.length) {
      container.innerHTML = (state.searchActive || state.searchEs)
        ? renderSearchSkeleton()
        : '<div class="empty-state"><div class="empty-icon">🎧</div><div class="empty-title">暂无搜索结果</div><div class="empty-desc">请尝试更换关键词或切换下载源</div></div>';
      return;
    }
    container.innerHTML = '';

    if (state.searchSingerHint) {
      const s = state.searchSingerHint;
      const hint = document.createElement('div');
      hint.className = 'hero-banner';
      hint.style.padding = '12px 16px';
      hint.style.marginBottom = '14px';
      hint.innerHTML = `
        <img class="hero-cover round" style="width:52px;height:52px" src="${escapeHtml(s.avatar_url)}" onerror="this.style.opacity=0.25" />
        <div class="hero-info" style="min-width:160px">
          <div style="font-weight:700;font-size:15px">歌手：${escapeHtml(s.singer_name)}</div>
          <div style="font-size:12px;color:var(--text-secondary)">共有 ${s.album_num || 0} 张专辑，点击可浏览全部专辑与精选</div>
        </div>
        <button class="btn-primary btn-sm" id="btn-search-jump-singer">查看全部专辑 →</button>
      `;
      hint.querySelector('#btn-search-jump-singer').addEventListener('click', () => {
        switchView('artists');
        openSingerDetail(s);
      });
      container.appendChild(hint);
    }

    container.appendChild(
      buildTrackTable(state.searchResults, {
        listId: 'search',
        showSource: true,
        rerender: renderSearchResults,
      })
    );

    renderLoadMoreFooter(container, {
      loading: state.searchLoadingMore || state.searchActive || Boolean(state.searchEs),
      loadingText: state.searchLoadingMore ? '正在加载更多音乐...' : '正在继续检索更多歌曲...',
      hasMore: state.searchHasMore,
      observerKey: 'search',
      sentinelId: 'search-load-sentinel',
      onLoadMore: triggerLoadMoreSearch,
    });
  }

  function renderLoadMoreFooter(container, opts) {
    const {
      loading = false,
      loadingText = '正在加载更多音乐...',
      hasMore = false,
      observerKey = 'search',
      sentinelId = '',
      onLoadMore,
    } = opts || {};

    if (loading) {
      const loadingWrap = document.createElement('div');
      loadingWrap.className = 'load-more-sentinel';
      loadingWrap.innerHTML = renderWaveLoader(loadingText);
      container.appendChild(loadingWrap);
    } else if (hasMore) {
      const moreWrap = document.createElement('div');
      if (sentinelId) moreWrap.id = sentinelId;
      moreWrap.className = 'load-more-sentinel';
      if (state.settings.auto_load_more) {
        moreWrap.innerHTML = '<span style="opacity:0.65">继续下滑自动加载更多歌曲</span>';
        container.appendChild(moreWrap);
        attachAutoLoadObserver(observerKey, moreWrap, onLoadMore);
      } else {
        const moreBtn = document.createElement('button');
        moreBtn.className = 'btn-ghost btn-sm';
        moreBtn.textContent = '加载更多歌曲 ↓';
        moreBtn.addEventListener('click', () => onLoadMore && onLoadMore());
        moreWrap.appendChild(moreBtn);
        container.appendChild(moreWrap);
      }
    }
  }

  function triggerLoadMoreSearch() {
    if (!state.searchHasMore || state.searchEs || state.searchLoadingMore || !state.searchKeyword) return;
    startSearch(state.searchKeyword, true);
  }

  function disconnectAutoLoadObserver(key) {
    if (state.autoLoadObservers[key]) {
      state.autoLoadObservers[key].disconnect();
      state.autoLoadObservers[key] = null;
    }
  }

  function attachAutoLoadObserver(key, sentinel, onTrigger) {
    disconnectAutoLoadObserver(key);
    if (!state.settings.auto_load_more || !onTrigger) return;

    const rootEl = document.querySelector('.views-container');
    const obs = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry && entry.isIntersecting) {
          onTrigger();
        }
      },
      { root: rootEl, threshold: 0.05 }
    );
    obs.observe(sentinel);
    state.autoLoadObservers[key] = obs;
  }

  const viewsContainerEl = document.querySelector('.views-container');
  const checkBottomAutoLoad = () => {
    if (!state.settings.auto_load_more) return;
    const nearBottom =
      viewsContainerEl.scrollTop + viewsContainerEl.clientHeight >= viewsContainerEl.scrollHeight - 40;
    if (!nearBottom) return;

    if ($('view-search').classList.contains('active')) {
      if (state.searchHasMore && !state.searchEs && !state.searchLoadingMore) {
        triggerLoadMoreSearch();
      }
    } else if ($('view-favorites').classList.contains('active') && state.activeFavArtistId && state.favPicker.tab === 'pick') {
      if (state.favPicker.hasMore && !state.favPicker.es && !state.favPicker.loadingMore) {
        triggerLoadMoreFavPicker();
      }
    } else if (
      $('view-artists').classList.contains('active') &&
      state.artistExplorer.selectedSinger &&
      !state.artistExplorer.selectedAlbum &&
      state.artistExplorer.tab === 'songs'
    ) {
      if (state.artistExplorer.songsHasMore && !state.artistExplorer.songsLoadingMore) {
        triggerLoadMoreSingerSongs();
      }
    }
  };
  viewsContainerEl.addEventListener('scroll', checkBottomAutoLoad, { passive: true });
  viewsContainerEl.addEventListener(
    'wheel',
    (e) => {
      if (e.deltaY > 0) checkBottomAutoLoad();
    },
    { passive: true }
  );

  // -------------------------------------------------------------------------
  // User Markers (Liked & Favorite Artist Songs) + Sorting Helpers
  // -------------------------------------------------------------------------
  function normText(s) {
    return String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
  }

  function applyMarkers(data) {
    state.markers = {
      likedPlaylistId: data.liked_playlist_id || 1,
      likedUids: new Set(data.liked_uids || []),
      likedSongKeys: new Set(data.liked_song_keys || []),
      favArtistTrackUids: new Set(data.fav_artist_track_uids || []),
      favArtistSongKeys: new Set(data.fav_artist_song_keys || []),
    };
  }

  async function loadUserMarkers() {
    try {
      const data = await apiJson('/api/user-markers');
      applyMarkers(data);
    } catch {
      // ignore
    }
  }

  function isTrackLiked(track) {
    if (!track) return false;
    if (state.markers.likedUids.has(track.track_uid)) return true;
    const key = `${normText(track.song_name)}||${normText((track.singers || '').split(',')[0])}`;
    return state.markers.likedSongKeys.has(key);
  }

  function isTrackInFavoriteArtist(track) {
    if (!track) return false;
    if (state.markers.favArtistTrackUids.has(track.track_uid)) return true;
    const key = `${normText(track.song_name)}||${normText((track.singers || '').split(',')[0])}`;
    return state.markers.favArtistSongKeys.has(key);
  }

  async function toggleLikeTrack(track) {
    try {
      const res = await apiJson('/api/favorites/toggle-like', {
        method: 'POST',
        body: JSON.stringify({ track }),
      });
      if (res.markers) applyMarkers(res.markers);
      await loadPlaylists();
      if ($('view-playlist').classList.contains('active') && state.activePlaylistId === res.playlist_id) {
        openPlaylistView(state.activePlaylistId);
      } else {
        refreshActiveTrackHighlights();
      }
      toast(res.liked ? `已添加到「我喜欢的音乐」: 《${track.song_name}》` : `已从「我喜欢的音乐」取消喜欢: 《${track.song_name}》`);
    } catch (err) {
      toast(err.message);
    }
  }

  async function toggleFavoriteArtistTrack(track) {
    const primary = (track.singers || '').split(',')[0].trim();
    if (!primary) {
      toast('缺少歌手信息');
      return;
    }
    try {
      const wasStarred = isTrackInFavoriteArtist(track);
      const fa = await apiJson('/api/favorite-artists', {
        method: 'POST',
        body: JSON.stringify({
          singer_name: primary,
          singer_mid: track.singer_mid || '',
          avatar_url: track.singer_mid
            ? `https://y.gtimg.cn/music/photo_new/T001R500x500M000${track.singer_mid}.jpg`
            : track.cover_url || '',
        }),
      });
      if (wasStarred) {
        await apiJson(`/api/favorite-artists/${fa.id}/tracks/remove`, {
          method: 'POST',
          body: JSON.stringify({ track_uid: track.track_uid }),
        });
        toast(`已从收藏歌手「${primary}」移除《${track.song_name}》`);
      } else {
        await apiJson(`/api/favorite-artists/${fa.id}/tracks`, {
          method: 'POST',
          body: JSON.stringify({ track }),
        });
        toast(`已将《${track.song_name}》添加到收藏歌手「${primary}」`);
      }
      await Promise.all([loadUserMarkers(), loadFavoriteArtists()]);
      refreshActiveTrackHighlights();
    } catch (err) {
      toast(err.message);
    }
  }

  function sortTrackList(tracks, sortCfg) {
    if (!sortCfg || !sortCfg.key || sortCfg.key === 'default') return tracks.slice();
    const { key, dir } = sortCfg;
    const factor = dir === 'desc' ? -1 : 1;
    return tracks.slice().sort((a, b) => {
      if (key === 'duration_s') {
        return ((Number(a.duration_s) || 0) - (Number(b.duration_s) || 0)) * factor;
      }
      const va = String(a[key] || '');
      const vb = String(b[key] || '');
      return va.localeCompare(vb, 'zh-Hans-CN') * factor;
    });
  }

  // -------------------------------------------------------------------------
  // Reusable Track Table Builder (with Sorting, Drag Reorder, +, ♥, ★)
  // -------------------------------------------------------------------------
  function createListFilterControl({
    initialValue = '',
    placeholder = '在当前列表内筛选...',
    totalCount = 0,
    unitLabel = '首',
    inputId = '',
    onFilter,
  }) {
    const wrap = document.createElement('div');
    wrap.className = 'list-filter-wrap';
    wrap.innerHTML = `
      <span class="list-filter-icon">⌕</span>
      <input type="search" class="list-filter-input" ${inputId ? `id="${escapeHtml(inputId)}"` : ''} placeholder="${escapeHtml(placeholder)}" autocomplete="off" />
      <button type="button" class="list-filter-clear hidden" title="清空筛选">✕</button>
      <span class="list-filter-count">共 ${totalCount} ${escapeHtml(unitLabel)}</span>
    `;
    const inputEl = wrap.querySelector('.list-filter-input');
    const clearBtn = wrap.querySelector('.list-filter-clear');
    const countEl = wrap.querySelector('.list-filter-count');
    inputEl.value = initialValue || '';

    const runFilter = (rawVal) => {
      const val = String(rawVal || '');
      const visible = onFilter(val);
      const hasQuery = Boolean(val.trim());
      clearBtn.classList.toggle('hidden', !val);
      countEl.classList.toggle('active', hasQuery);
      countEl.textContent = hasQuery
        ? `匹配 ${visible} / ${totalCount} ${unitLabel}`
        : `共 ${totalCount} ${unitLabel}`;
    };

    inputEl.addEventListener('input', () => runFilter(inputEl.value));
    clearBtn.addEventListener('click', () => {
      inputEl.value = '';
      runFilter('');
      inputEl.focus();
    });

    return { wrap, inputEl, runFilter };
  }

  function buildTrackTable(tracks, opts = {}) {
    const {
      listId = '',
      showSource = true,
      onRemove = null,
      favoriteArtistId = null,
      likedUids = null,
      onToggleArtistPick = null,
      onReorder = null,
      onPersistSort = null,
      rerender = null,
      filterPlaceholder = '在当前列表内搜歌名 / 歌手 / 专辑...',
    } = opts;

    const sortCfg = listId ? state.tableSorts[listId] || { key: 'default', dir: 'asc' } : { key: 'default', dir: 'asc' };
    const sortedTracks = sortTrackList(tracks, sortCfg);
    const initialFilter = listId ? state.tableFilters[listId] || '' : '';
    const canDrag = Boolean(onReorder) && sortCfg.key === 'default';

    const wrapper = document.createElement('div');
    wrapper.className = 'sortable-table-wrap';
    let filterCtrl = null;
    const rowEntries = [];
    let filterEmptyRow = null;

    // Sort + in-list filter toolbar
    if (listId) {
      const toolbar = document.createElement('div');
      toolbar.className = 'sort-toolbar';
      const curOpt = sortCfg.key === 'default' ? 'default' : `${sortCfg.key}:${sortCfg.dir}`;
      toolbar.innerHTML = `
        <div class="sort-controls">
          <span class="sort-label">列表排序:</span>
          <select class="sort-select">
            <option value="default">默认顺序${canDrag ? '（支持拖拽行排序）' : ''}</option>
            <option value="song_name:asc">歌名 A → Z</option>
            <option value="song_name:desc">歌名 Z → A</option>
            <option value="singers:asc">歌手 A → Z</option>
            <option value="singers:desc">歌手 Z → A</option>
            <option value="album:asc">专辑 A → Z</option>
            <option value="duration_s:asc">时长 短 → 长</option>
            <option value="duration_s:desc">时长 长 → 短</option>
          </select>
        </div>
        <div class="sort-controls"></div>
      `;
      const sel = toolbar.querySelector('.sort-select');
      sel.value = curOpt;
      sel.addEventListener('change', () => {
        if (sel.value === 'default') {
          state.tableSorts[listId] = { key: 'default', dir: 'asc' };
        } else {
          const [k, d] = sel.value.split(':');
          state.tableSorts[listId] = { key: k, dir: d };
        }
        if (rerender) rerender();
        else refreshActiveTrackHighlights();
      });

      const rightControls = toolbar.querySelectorAll('.sort-controls')[1];
      filterCtrl = createListFilterControl({
        initialValue: initialFilter,
        placeholder: filterPlaceholder,
        totalCount: sortedTracks.length,
        unitLabel: '首',
        onFilter: (rawVal) => {
          state.tableFilters[listId] = rawVal;
          const terms = rawVal.trim().toLowerCase().split(/\s+/).filter(Boolean);
          let visible = 0;
          rowEntries.forEach(({ tr, text }) => {
            const matched = !terms.length || terms.every((t) => text.includes(t));
            tr.style.display = matched ? '' : 'none';
            if (canDrag) tr.draggable = !terms.length;
            if (matched) visible += 1;
          });
          if (filterEmptyRow) {
            const showEmpty = sortedTracks.length > 0 && visible === 0;
            filterEmptyRow.style.display = showEmpty ? '' : 'none';
            if (showEmpty) {
              filterEmptyRow.querySelector('td').textContent = `在当前列表中未找到匹配「${rawVal.trim()}」的歌曲`;
            }
          }
          return visible;
        },
      });
      rightControls.appendChild(filterCtrl.wrap);

      if (onPersistSort && sortCfg.key !== 'default') {
        const saveSortBtn = document.createElement('button');
        saveSortBtn.className = 'btn-ghost btn-xs';
        saveSortBtn.textContent = '保存当前排序为默认顺序';
        saveSortBtn.addEventListener('click', async () => {
          await onPersistSort(sortedTracks.map((t) => t.track_uid));
          state.tableSorts[listId] = { key: 'default', dir: 'asc' };
          toast('已保存为新的歌单顺序');
        });
        rightControls.appendChild(saveSortBtn);
      }
      wrapper.appendChild(toolbar);
    }

    const table = document.createElement('table');
    table.className = 'track-table';

    const sortArrow = (key) => {
      if (sortCfg.key !== key) return '<span style="opacity:0.4"> ↕</span>';
      return sortCfg.dir === 'asc' ? ' ↑' : ' ↓';
    };

    table.innerHTML = `
      <thead>
        <tr>
          <th class="th-sortable ${sortCfg.key === 'default' ? 'active' : ''}" data-sort="default" style="width:52px" title="恢复默认排序">#</th>
          <th class="th-sortable ${sortCfg.key === 'song_name' ? 'active' : ''}" data-sort="song_name">歌曲${sortArrow('song_name')}</th>
          <th class="th-sortable ${sortCfg.key === 'singers' ? 'active' : ''}" data-sort="singers">歌手${sortArrow('singers')}</th>
          <th class="th-sortable ${sortCfg.key === 'album' ? 'active' : ''}" data-sort="album">专辑${sortArrow('album')}</th>
          <th class="th-sortable ${sortCfg.key === 'duration_s' ? 'active' : ''}" data-sort="duration_s" style="width:92px">时长${sortArrow('duration_s')}</th>
          <th style="width:265px; text-align:right">操作</th>
        </tr>
      </thead>
      <tbody></tbody>
    `;

    if (listId) {
      table.querySelectorAll('th.th-sortable').forEach((th) => {
        th.addEventListener('click', () => {
          const key = th.dataset.sort;
          if (key === 'default') {
            state.tableSorts[listId] = { key: 'default', dir: 'asc' };
          } else if (sortCfg.key === key) {
            state.tableSorts[listId] =
              sortCfg.dir === 'asc' ? { key, dir: 'desc' } : { key: 'default', dir: 'asc' };
          } else {
            state.tableSorts[listId] = { key, dir: 'asc' };
          }
          if (rerender) rerender();
          else refreshActiveTrackHighlights();
        });
      });
    }

    const tbody = table.querySelector('tbody');
    const playingUid = state.queue[state.currentIndex]?.track_uid;
    let dragSrcUid = null;

    sortedTracks.forEach((track, idx) => {
      const tr = document.createElement('tr');
      tr.className = `track-row ${playingUid === track.track_uid ? 'playing' : ''}`;
      if (canDrag) {
        tr.draggable = true;
        tr.dataset.uid = track.track_uid;
      }

      const extBadge = track.ext
        ? `<span class="badge ${track.lossless ? 'badge-lossless' : ''}">${escapeHtml(track.ext.toUpperCase())}${track.file_size ? ' · ' + escapeHtml(track.file_size) : ''}</span>`
        : '';
      const localBadge = track.is_downloaded ? '<span class="badge badge-local">已下载</span>' : '';
      const srcBadge = showSource && track.source_label ? `<span class="badge badge-source">${escapeHtml(track.source_label)}</span>` : '';

      const thumbHtml = track.cover_url
        ? `<img class="track-thumb" src="${escapeHtml(track.cover_url)}" loading="lazy" onerror="this.style.display='none'" />`
        : `<div class="track-thumb-fallback">♪</div>`;

      tr.innerHTML = `
        <td style="color:var(--text-muted)">${canDrag ? '<span class="drag-handle" title="拖拽调整顺序">⋮⋮</span>' : ''}${idx + 1}</td>
        <td>
          <div class="track-main-cell">
            ${thumbHtml}
            <div class="track-name-wrap">
              <div class="track-title" title="${escapeHtml(track.song_name)}">${escapeHtml(track.song_name)}</div>
              <div class="track-sub-meta">${extBadge}${localBadge}${srcBadge}</div>
            </div>
          </div>
        </td>
        <td style="color:var(--text-secondary)">${escapeHtml(track.singers)}</td>
        <td style="color:var(--text-muted)">${escapeHtml(track.album || '—')}</td>
        <td style="color:var(--text-muted); font-variant-numeric:tabular-nums">${escapeHtml(track.duration || formatTime(track.duration_s) || '--:--')}</td>
        <td><div class="row-actions"></div></td>
      `;

      tr.querySelector('.track-title').addEventListener('click', () => playFromList(sortedTracks, idx));
      tr.addEventListener('dblclick', () => playFromList(sortedTracks, idx));

      if (canDrag) {
        tr.addEventListener('dragstart', (e) => {
          dragSrcUid = track.track_uid;
          beginDragScroll(viewsContainerEl);
          tr.classList.add('dragging');
          e.dataTransfer.effectAllowed = 'move';
        });
        tr.addEventListener('dragend', () => {
          endDragScroll();
          tr.classList.remove('dragging');
          tbody.querySelectorAll('.drag-over').forEach((el) => el.classList.remove('drag-over'));
        });
        tr.addEventListener('dragover', (e) => {
          e.preventDefault();
          if (dragSrcUid && dragSrcUid !== track.track_uid) tr.classList.add('drag-over');
        });
        tr.addEventListener('dragleave', () => tr.classList.remove('drag-over'));
        tr.addEventListener('drop', async (e) => {
          e.preventDefault();
          tr.classList.remove('drag-over');
          if (!dragSrcUid || dragSrcUid === track.track_uid) return;
          const uids = sortedTracks.map((t) => t.track_uid);
          const fromIdx = uids.indexOf(dragSrcUid);
          const toIdx = uids.indexOf(track.track_uid);
          if (fromIdx < 0 || toIdx < 0) return;
          const [moved] = uids.splice(fromIdx, 1);
          uids.splice(toIdx, 0, moved);
          await onReorder(uids);
        });
      }

      const actions = tr.querySelector('.row-actions');
      const playBtn = document.createElement('button');
      playBtn.className = 'row-btn primary';
      playBtn.textContent = playingUid === track.track_uid ? '播放中' : '▶ 播放';
      playBtn.addEventListener('click', () => playFromList(sortedTracks, idx));
      actions.appendChild(playBtn);

      // 1. "+" Add to user-created playlists
      const addPlBtn = document.createElement('button');
      addPlBtn.className = 'row-btn icon-action';
      addPlBtn.title = '添加到自己创建的歌单';
      addPlBtn.textContent = '＋';
      addPlBtn.addEventListener('click', () => openAddToPlaylistModal(track));
      actions.appendChild(addPlBtn);

      // 2. "♥" Heart: Add to / remove from "我喜欢的音乐"
      const liked = isTrackLiked(track);
      const heartBtn = document.createElement('button');
      heartBtn.className = `row-btn icon-action heart-btn ${liked ? 'is-liked' : ''}`;
      heartBtn.title = liked ? '取消喜欢（从我喜欢的音乐移除）' : '添加到我的喜欢';
      heartBtn.textContent = liked ? '♥' : '♡';
      heartBtn.addEventListener('click', () => toggleLikeTrack(track));
      actions.appendChild(heartBtn);

      // 3. "★" Star: Add to / toggle in favorite artist playlist
      if (favoriteArtistId && onToggleArtistPick) {
        const picked = likedUids && likedUids.has(track.track_uid);
        const pickBtn = document.createElement('button');
        pickBtn.className = `row-btn icon-action star-btn ${picked ? 'is-starred' : ''}`;
        pickBtn.title = picked ? '已收藏到当前歌手歌单（点击移除）' : '添加到收藏的歌手中';
        pickBtn.textContent = picked ? '★' : '☆';
        pickBtn.addEventListener('click', () => onToggleArtistPick(track, picked));
        actions.appendChild(pickBtn);
      } else {
        const starred = isTrackInFavoriteArtist(track);
        const starBtn = document.createElement('button');
        starBtn.className = `row-btn icon-action star-btn ${starred ? 'is-starred' : ''}`;
        starBtn.title = starred ? '已在收藏的歌手歌单中（点击移除）' : '添加到收藏的歌手中';
        starBtn.textContent = starred ? '★' : '☆';
        starBtn.addEventListener('click', () => toggleFavoriteArtistTrack(track));
        actions.appendChild(starBtn);
      }

      const dlBtn = document.createElement('button');
      dlBtn.className = 'row-btn icon-action';
      dlBtn.title = track.is_downloaded ? '已下载到本地' : '下载到本地';
      dlBtn.textContent = track.is_downloaded ? '✓' : '↓';
      dlBtn.addEventListener('click', () => triggerDownload(track));
      actions.appendChild(dlBtn);

      if (onRemove) {
        const rmBtn = document.createElement('button');
        rmBtn.className = 'row-btn icon-action';
        rmBtn.title = '移除';
        rmBtn.textContent = '✕';
        rmBtn.addEventListener('click', () => onRemove(track));
        actions.appendChild(rmBtn);
      }

      rowEntries.push({
        tr,
        text: `${track.song_name || ''} ${track.singers || ''} ${track.album || ''} ${track.ext || ''}`.toLowerCase(),
      });
      tbody.appendChild(tr);
    });

    if (listId) {
      filterEmptyRow = document.createElement('tr');
      filterEmptyRow.style.display = 'none';
      filterEmptyRow.innerHTML = `<td colspan="6" class="filter-empty-cell"></td>`;
      tbody.appendChild(filterEmptyRow);
      if (filterCtrl && initialFilter) {
        filterCtrl.runFilter(initialFilter);
      }
    }

    wrapper.appendChild(table);
    return wrapper;
  }

  // -------------------------------------------------------------------------
  // Drag-and-Drop Wheel + Edge Auto-Scroll Support
  function beginDragScroll(scroller) {
    state.activeDragScroller = scroller || viewsContainerEl;
  }
  function endDragScroll() {
    state.activeDragScroller = null;
  }
  window.addEventListener(
    'wheel',
    (e) => {
      const scroller = state.activeDragScroller;
      if (!scroller) return;
      e.preventDefault();
      scroller.scrollTop += e.deltaY;
    },
    { passive: false }
  );
  document.addEventListener('dragover', (e) => {
    const scroller = state.activeDragScroller;
    if (!scroller) return;
    const rect = scroller.getBoundingClientRect();
    const edge = 64;
    if (e.clientY < rect.top + edge) {
      scroller.scrollTop -= Math.max(4, Math.round(((rect.top + edge - e.clientY) / edge) * 18));
    } else if (e.clientY > rect.bottom - edge) {
      scroller.scrollTop += Math.max(4, Math.round(((e.clientY - (rect.bottom - edge)) / edge) * 18));
    }
  });
  document.addEventListener('dragend', endDragScroll);
  document.addEventListener('drop', endDragScroll);

  // Audio Engine, Queue & Synced Lyrics
  // -------------------------------------------------------------------------
  function playFromList(list, startIndex = 0) {
    if (!list || !list.length) return;
    state.queue = list.map((t) => ({ ...t }));
    playAtIndex(startIndex);
    renderQueue();
  }

  async function playAtIndex(idx) {
    if (idx < 0 || idx >= state.queue.length) return;
    state.currentIndex = idx;
    const track = state.queue[idx];
    updateNowPlayingMeta(track);
    renderQueue();
    refreshActiveTrackHighlights();

    if (!track.is_downloaded && !track.ext) {
      $('mini-artist').textContent = `${track.singers || ''} · 正在极速缓冲...`;
    }

    const srcUrl = `/api/audio?uid=${encodeURIComponent(track.track_uid)}`;
    audio.src = srcUrl;
    audio.volume = state.lastVolume;
    try {
      await audio.play();
    } catch (err) {
      if (err.name !== 'AbortError') {
        toast(`播放失败: ${err.message}`);
      }
    }

    if (state.queue[state.currentIndex]?.track_uid === track.track_uid) {
      $('mini-artist').textContent = track.singers || '未知艺人';
    }

    // Load lyrics and refresh metadata from RAM cache
    loadTrackLyrics(track);
    if (!track.ext && !track.is_downloaded) {
      apiJson('/api/tracks/resolve', {
        method: 'POST',
        body: JSON.stringify({ track_uid: track.track_uid }),
      })
        .then((updated) => {
          if (state.queue[state.currentIndex]?.track_uid === track.track_uid) {
            Object.assign(state.queue[state.currentIndex], updated);
            updateNowPlayingMeta(state.queue[state.currentIndex]);
            if (updated.lyric && !state.parsedLyrics.length) {
              applyLyricsText(updated.lyric);
            }
          }
        })
        .catch(() => {});
    }

    // Pre-resolve the next track in queue so switching songs is instantaneous
    const nextTrack = state.queue[(idx + 1) % state.queue.length];
    if (nextTrack && nextTrack.track_uid !== track.track_uid && !nextTrack.is_downloaded) {
      apiJson('/api/tracks/prefetch', {
        method: 'POST',
        body: JSON.stringify({ track_uid: nextTrack.track_uid }),
      }).catch(() => {});
    }
  }

  function refreshActiveTrackHighlights() {
    if ($('view-search').classList.contains('active')) renderSearchResults();
    if ($('view-local').classList.contains('active')) renderLocalTracks();
    if ($('view-playlist').classList.contains('active') && state.activePlaylistId) {
      openPlaylistView(state.activePlaylistId);
    }
    if ($('view-artists').classList.contains('active')) {
      if (state.artistExplorer.selectedAlbum) renderAlbumDetail(state.artistExplorer.selectedAlbum);
      else if (state.artistExplorer.selectedSinger) renderSingerDetail();
    }
    if ($('view-favorites').classList.contains('active') && state.activeFavArtistId) {
      openFavoriteArtistDetail(state.activeFavArtistId, state.favPicker.tab === 'pick', true);
    }
  }

  function updateNowPlayingMeta(track) {
    const title = track?.song_name || '未在播放';
    const artist = track?.singers || '未知艺人';
    const album = track?.album || '未知专辑';
    const cover = track?.cover_url || '';

    $('mini-title').textContent = title;
    $('mini-artist').textContent = artist;
    $('np-title').textContent = title;
    $('np-artist-link').textContent = artist;
    $('np-album-link').textContent = album;
    $('np-source-badge').textContent = track?.source_label || 'QQ音乐';

    if (track?.ext) {
      $('np-quality-badge').textContent = track.lossless ? `${track.ext.toUpperCase()} 无损` : track.ext.toUpperCase();
      $('np-quality-badge').classList.remove('hidden');
    } else {
      $('np-quality-badge').classList.add('hidden');
    }

    if (cover) {
      $('mini-cover').src = cover;
      $('mini-cover').classList.remove('hidden');
      $('mini-cover-placeholder').classList.add('hidden');

      $('np-cover').src = cover;
      $('np-cover').classList.remove('hidden');
      $('np-cover-placeholder').classList.add('hidden');

      $('np-vinyl-cover').src = cover;
      $('np-vinyl-cover').classList.remove('hidden');
      $('np-vinyl-placeholder').classList.add('hidden');

      $('np-backdrop').style.backgroundImage = `url("${cover}")`;
      immersiveArt.setCover(cover);
    } else {
      $('mini-cover').classList.add('hidden');
      $('mini-cover-placeholder').classList.remove('hidden');
      $('np-cover').classList.add('hidden');
      $('np-cover-placeholder').classList.remove('hidden');
      $('np-vinyl-cover').classList.add('hidden');
      $('np-vinyl-placeholder').classList.remove('hidden');
      $('np-backdrop').style.backgroundImage = '';
      immersiveArt.setCover('');
    }
    updateLyricOffsetDisplay();
    if ('mediaSession' in navigator && track) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title,
          artist,
          album,
          artwork: cover ? [{ src: cover, sizes: '512x512', type: 'image/jpeg' }] : [],
        });
      } catch {
        // ignore unsupported mediaSession metadata
      }
    }
  }

  // -------------------------------------------------------------------------
  // Multi-Tone Probabilistic Dynamic Visual Engine (6 GitHub-Inspired Algos)
  // -------------------------------------------------------------------------
  const immersiveArt = window.createMusicBoxEffectsEngine({ $, audio, state, escapeHtml });

  async function loadTrackLyrics(track) {
    state.parsedLyrics = [];
    state.plainLyrics = [];
    state.activeLyricIdx = -1;
    $('lyrics-list').innerHTML = '<div class="lyric-empty">正在加载歌词...</div>';

    if (track.lyric) {
      applyLyricsText(track.lyric);
      return;
    }
    try {
      const data = await apiJson(`/api/lyrics?uid=${encodeURIComponent(track.track_uid)}`);
      if (state.queue[state.currentIndex]?.track_uid === track.track_uid) {
        applyLyricsText(data.lyric || '');
      }
    } catch {
      $('lyrics-list').innerHTML = '<div class="lyric-empty">暂无歌词，尽情享受旋律</div>';
    }
  }

  function parseLrc(raw) {
    const lines = String(raw || '').split(/\r?\n/);
    const timed = [];
    const plain = [];
    const tagRe = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

    for (const line of lines) {
      const matches = [...line.matchAll(tagRe)];
      const text = line.replace(tagRe, '').trim();
      if (matches.length) {
        if (!text) continue;
        for (const m of matches) {
          const min = parseInt(m[1], 10);
          const sec = parseInt(m[2], 10);
          const msRaw = m[3] || '0';
          const ms = parseInt(msRaw.padEnd(3, '0').slice(0, 3), 10) / 1000;
          timed.push({ time: min * 60 + sec + ms, text });
        }
      } else if (text && !/^\[(ti|ar|al|by|offset):/i.test(line)) {
        plain.push(text);
      }
    }
    timed.sort((a, b) => a.time - b.time);
    return { timed, plain };
  }

  function applyLyricsText(raw) {
    const listEl = $('lyrics-list');
    if (!raw || !raw.trim()) {
      state.parsedLyrics = [];
      state.plainLyrics = [];
      listEl.innerHTML = '<div class="lyric-empty">纯音乐或暂无歌词，请欣赏</div>';
      return;
    }
    const { timed, plain } = parseLrc(raw);
    state.parsedLyrics = timed;
    state.plainLyrics = plain;
    state.activeLyricIdx = -1;
    listEl.innerHTML = '';

    if (timed.length) {
      timed.forEach((item, i) => {
        const div = document.createElement('div');
        div.className = 'lyric-line';
        div.dataset.idx = i;
        div.textContent = item.text;
        div.addEventListener('click', () => {
          if (audio.duration) {
            audio.currentTime = item.time;
            if (audio.paused) audio.play().catch(() => {});
          }
        });
        listEl.appendChild(div);
      });
    } else if (plain.length) {
      plain.forEach((text) => {
        const div = document.createElement('div');
        div.className = 'lyric-line plain';
        div.textContent = text;
        listEl.appendChild(div);
      });
    } else {
      listEl.innerHTML = '<div class="lyric-empty">暂无歌词</div>';
    }
  }

  const LYRIC_OFFSET_KEY = 'musicbox_lyric_offsets_v1';
  const RESUME_STATE_KEY = 'musicbox_resume_v1';
  let lyricOffsetMap = {};
  try {
    lyricOffsetMap = JSON.parse(localStorage.getItem(LYRIC_OFFSET_KEY) || '{}') || {};
  } catch {
    lyricOffsetMap = {};
  }

  function getTrackLyricOffset() {
    const uid = state.queue[state.currentIndex]?.track_uid;
    return uid ? Number(lyricOffsetMap[uid] || 0) : 0;
  }

  function updateLyricOffsetDisplay() {
    const track = state.queue[state.currentIndex];
    const nameEl = $('pref-lyric-track-name');
    if (nameEl) {
      nameEl.textContent = track
        ? `当前曲目：《${track.song_name}》（按单曲自动记忆偏移）`
        : '当前曲目：未在播放（播放歌曲后可微调该曲歌词偏移）';
    }
    const el = $('pref-lyric-offset-val');
    if (!el) return;
    const off = getTrackLyricOffset();
    const sign = off > 0 ? '+' : '';
    el.textContent = `${sign}${off.toFixed(1)}s`;
  }

  function adjustLyricOffset(delta) {
    const uid = state.queue[state.currentIndex]?.track_uid;
    if (!uid) {
      toast('请先播放一首歌曲后再调整歌词偏移');
      return;
    }
    const next = delta === 0 ? 0 : Math.max(-15, Math.min(15, Math.round((getTrackLyricOffset() + delta) * 10) / 10));
    if (next === 0) delete lyricOffsetMap[uid];
    else lyricOffsetMap[uid] = next;
    try {
      localStorage.setItem(LYRIC_OFFSET_KEY, JSON.stringify(lyricOffsetMap));
    } catch {
      // ignore quota error
    }
    state.activeLyricIdx = -1;
    updateLyricOffsetDisplay();
    syncLyricScroll(audio.currentTime || 0);
  }

  $('pref-lyric-minus')?.addEventListener('click', () => adjustLyricOffset(-0.5));
  $('pref-lyric-plus')?.addEventListener('click', () => adjustLyricOffset(0.5));
  $('pref-lyric-reset')?.addEventListener('click', () => {
    adjustLyricOffset(0);
    toast('已重置本曲歌词时间偏移');
  });

  function syncLyricScroll(currentTime) {
    if (!state.parsedLyrics.length) return;
    const effective = Math.max(0, currentTime + getTrackLyricOffset());
    let idx = -1;
    for (let i = 0; i < state.parsedLyrics.length; i++) {
      if (effective + 0.15 >= state.parsedLyrics[i].time) idx = i;
      else break;
    }
    if (idx === state.activeLyricIdx) return;
    state.activeLyricIdx = idx;

    const nodes = $('lyrics-list').querySelectorAll('.lyric-line');
    nodes.forEach((el, i) => el.classList.toggle('active', i === idx));
    if (idx >= 0 && nodes[idx]) {
      const vp = $('lyrics-viewport');
      const target = nodes[idx].offsetTop - vp.clientHeight * 0.42;
      vp.scrollTo({ top: Math.max(0, target), behavior: 'smooth' });
    }
  }

  let lastSnapshotSavedAt = 0;
  function savePlaybackSnapshot(force = false) {
    const now = Date.now();
    if (!force && now - lastSnapshotSavedAt < 3000) return;
    lastSnapshotSavedAt = now;
    try {
      if (!state.queue.length || state.currentIndex < 0) {
        localStorage.removeItem(RESUME_STATE_KEY);
        return;
      }
      const compactQueue = state.queue.slice(0, 120).map((t) => ({
        track_uid: t.track_uid,
        source: t.source,
        source_label: t.source_label,
        identifier: t.identifier,
        song_name: t.song_name,
        singers: t.singers,
        singer_mid: t.singer_mid || '',
        album: t.album || '',
        album_mid: t.album_mid || '',
        ext: t.ext || '',
        file_size: t.file_size || '',
        duration_s: t.duration_s || 0,
        duration: t.duration || '',
        cover_url: t.cover_url || '',
        is_downloaded: Boolean(t.is_downloaded),
        lossless: Boolean(t.lossless),
      }));
      localStorage.setItem(
        RESUME_STATE_KEY,
        JSON.stringify({
          queue: compactQueue,
          currentIndex: Math.min(state.currentIndex, compactQueue.length - 1),
          currentTime: Number(audio.currentTime || 0),
          playMode: state.playMode,
          volume: state.lastVolume,
        })
      );
    } catch {
      // ignore storage errors
    }
  }

  function restorePlaybackSnapshot() {
    try {
      const raw = localStorage.getItem(RESUME_STATE_KEY);
      if (!raw) return;
      const snap = JSON.parse(raw);
      if (!snap || !Array.isArray(snap.queue) || !snap.queue.length) return;
      state.queue = snap.queue;
      state.currentIndex = Math.max(0, Math.min(Number(snap.currentIndex || 0), snap.queue.length - 1));
      if (['loop', 'single', 'shuffle'].includes(snap.playMode)) {
        state.playMode = snap.playMode;
        const labels = { loop: '↻', single: '↺', shuffle: '⇄' };
        $('btn-play-mode').textContent = labels[state.playMode];
        $('np-btn-mode').textContent = labels[state.playMode];
      }
      if (typeof snap.volume === 'number' && Number.isFinite(snap.volume)) {
        state.lastVolume = Math.max(0, Math.min(1, snap.volume));
        audio.volume = state.lastVolume;
        if ($('volume-slider')) $('volume-slider').value = state.lastVolume;
      }
      const track = state.queue[state.currentIndex];
      updateNowPlayingMeta(track);
      renderQueue();
      loadTrackLyrics(track);
      const resumeAt = Math.max(0, Number(snap.currentTime || 0));
      audio.src = `/api/audio?uid=${encodeURIComponent(track.track_uid)}`;
      audio.addEventListener(
        'loadedmetadata',
        () => {
          if (resumeAt > 0 && audio.duration && resumeAt < audio.duration - 1) {
            audio.currentTime = resumeAt;
          }
        },
        { once: true }
      );
    } catch {
      // ignore corrupt snapshot
    }
  }

  // Audio events
  function setPlayIcon(playing) {
    $('btn-play-pause').textContent = playing ? '⏸' : '▶';
    $('np-btn-play-pause').textContent = playing ? '⏸' : '▶';
    $('now-playing-overlay').classList.toggle('is-playing', playing);
    if (!playing) $('now-playing-overlay').classList.remove('immersive-idle');
  }

  audio.addEventListener('play', () => {
    setPlayIcon(true);
    savePlaybackSnapshot(true);
    resetImmersiveIdleTimer();
  });
  audio.addEventListener('pause', () => {
    setPlayIcon(false);
    savePlaybackSnapshot(true);
  });
  audio.addEventListener('timeupdate', () => {
    if (state.isSeeking) return;
    const cur = audio.currentTime || 0;
    const dur = audio.duration || state.queue[state.currentIndex]?.duration_s || 0;
    const pct = dur > 0 ? Math.min(100, (cur / dur) * 100) : 0;
    $('seek-slider').value = pct;
    $('np-seek-slider').value = pct;
    $('time-current').textContent = formatTime(cur);
    $('np-time-current').textContent = formatTime(cur);
    $('time-total').textContent = formatTime(dur);
    $('np-time-total').textContent = formatTime(dur);
    syncLyricScroll(cur);
    savePlaybackSnapshot(false);
  });
  window.addEventListener('beforeunload', () => savePlaybackSnapshot(true));

  async function commitFinishedTrackToCache(track) {
    if (!track || !track.track_uid || track.is_downloaded) return;
    try {
      const res = await apiJson('/api/cache/commit', {
        method: 'POST',
        body: JSON.stringify({ track }),
      });
      if (res.stats) {
        state.settings.cache_stats = res.stats;
        renderPreferencesUI();
        if (res.stats.exceeded) {
          toast(`⚠ 缓存已使用 ${res.stats.used_gb} GB，超过设定的 ${res.stats.limit_gb} GB 上限，请注意调整！`);
        }
      }
      if (res.cached && !res.already_cached) {
        toast(`已缓存《${track.song_name}》（下载时将直接从缓存秒移）`);
      }
    } catch {
      // background cache failure should not interrupt playback
    }
  }

  audio.addEventListener('ended', () => {
    const finishedTrack = state.queue[state.currentIndex];
    if (finishedTrack) commitFinishedTrackToCache(finishedTrack);
    if (state.playMode === 'single') {
      audio.currentTime = 0;
      audio.play().catch(() => {});
    } else {
      playNext();
    }
  });

  function togglePlayPause() {
    if (!audio.src) {
      if (state.queue.length) playAtIndex(0);
      else toast('请先选择一首歌曲播放');
      return;
    }
    if (audio.paused) audio.play().catch((e) => toast(e.message));
    else audio.pause();
  }

  function playPrev() {
    if (!state.queue.length) return;
    if (state.playMode === 'shuffle') {
      playAtIndex(Math.floor(Math.random() * state.queue.length));
      return;
    }
    const prev = (state.currentIndex - 1 + state.queue.length) % state.queue.length;
    playAtIndex(prev);
  }

  function playNext() {
    if (!state.queue.length) return;
    if (state.playMode === 'shuffle') {
      playAtIndex(Math.floor(Math.random() * state.queue.length));
      return;
    }
    const next = (state.currentIndex + 1) % state.queue.length;
    playAtIndex(next);
  }

  function cyclePlayMode() {
    const order = ['loop', 'single', 'shuffle'];
    const labels = { loop: '↻', single: '↺', shuffle: '⇄' };
    const tips = { loop: '播放模式：顺序循环', single: '播放模式：单曲循环', shuffle: '播放模式：随机播放' };
    state.playMode = order[(order.indexOf(state.playMode) + 1) % order.length];
    $('btn-play-mode').textContent = labels[state.playMode];
    $('np-btn-mode').textContent = labels[state.playMode];
    $('btn-play-mode').title = tips[state.playMode];
    savePlaybackSnapshot(true);
    toast(tips[state.playMode]);
  }

  $('btn-play-pause').addEventListener('click', togglePlayPause);
  $('np-btn-play-pause').addEventListener('click', togglePlayPause);
  $('btn-prev').addEventListener('click', playPrev);
  $('np-btn-prev').addEventListener('click', playPrev);
  $('btn-next').addEventListener('click', playNext);

  // Expose tray & MediaSession controls
  window.MusicBox = {
    togglePlayPause,
    prevTrack: playPrev,
    nextTrack: playNext,
  };
  if ('mediaSession' in navigator) {
    try {
      navigator.mediaSession.setActionHandler('play', () => audio.play().catch(() => {}));
      navigator.mediaSession.setActionHandler('pause', () => audio.pause());
      navigator.mediaSession.setActionHandler('previoustrack', playPrev);
      navigator.mediaSession.setActionHandler('nexttrack', playNext);
    } catch {
      // ignore unsupported handlers
    }
  }
  $('np-btn-next').addEventListener('click', playNext);
  $('btn-play-mode').addEventListener('click', cyclePlayMode);
  $('np-btn-mode').addEventListener('click', cyclePlayMode);

  [$('seek-slider'), $('np-seek-slider')].forEach((slider) => {
    slider.addEventListener('input', () => {
      state.isSeeking = true;
      const dur = audio.duration || 0;
      const target = (Number(slider.value) / 100) * dur;
      $('time-current').textContent = formatTime(target);
      $('np-time-current').textContent = formatTime(target);
    });
    slider.addEventListener('change', () => {
      const dur = audio.duration || 0;
      if (dur > 0) {
        audio.currentTime = (Number(slider.value) / 100) * dur;
      }
      state.isSeeking = false;
    });
  });

  $('volume-slider').addEventListener('input', (e) => {
    const v = Number(e.target.value);
    audio.volume = v;
    state.lastVolume = v;
    $('btn-mute').textContent = v === 0 ? '🔇' : v < 0.45 ? '🔉' : '🔊';
  });
  $('btn-mute').addEventListener('click', () => {
    if (audio.volume > 0) {
      state.lastVolume = audio.volume;
      audio.volume = 0;
      $('volume-slider').value = 0;
      $('btn-mute').textContent = '🔇';
    } else {
      audio.volume = state.lastVolume || 0.85;
      $('volume-slider').value = audio.volume;
      $('btn-mute').textContent = '🔊';
    }
  });

  // Now Playing Overlay, Immersive Mode & Fullscreen toggles
  function applyImmersiveModeUI() {
    const overlay = $('now-playing-overlay');
    const btn = $('btn-toggle-immersive');
    overlay.classList.toggle('immersive-mode', state.immersiveMode);
    if (btn) {
      btn.classList.toggle('active', state.immersiveMode);
      btn.textContent = state.immersiveMode ? '✦ 沉浸模式' : '▤ 经典封面';
    }
    if (overlay.classList.contains('open') && state.immersiveMode) {
      immersiveArt.start();
    } else {
      immersiveArt.stop();
    }
  }

  function updateFullscreenButtonUI() {
    const btn = $('btn-toggle-fullscreen');
    if (btn) {
      btn.classList.toggle('active', state.isFullscreen);
      btn.textContent = state.isFullscreen ? '⤢ 退出全屏' : '⛶ 全屏沉浸';
    }
  }

  async function toggleAppFullscreen() {
    try {
      if (window.pywebview?.api?.toggle_fullscreen) {
        state.isFullscreen = Boolean(await window.pywebview.api.toggle_fullscreen());
        updateFullscreenButtonUI();
        return;
      }
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        state.isFullscreen = true;
      } else {
        await document.exitFullscreen();
        state.isFullscreen = false;
      }
      updateFullscreenButtonUI();
    } catch {
      toast('当前窗口不支持全屏切换');
    }
  }

  document.addEventListener('fullscreenchange', () => {
    state.isFullscreen = Boolean(document.fullscreenElement);
    updateFullscreenButtonUI();
  });

  function openNowPlaying() {
    $('now-playing-overlay').classList.add('open');
    applyImmersiveModeUI();
    resetImmersiveIdleTimer();
  }
  function closeNowPlaying() {
    $('now-playing-overlay').classList.remove('open');
    $('now-playing-overlay').classList.remove('immersive-idle');
    hideFxMenu();
    immersiveArt.stop();
  }
  $('player-open-now-playing').addEventListener('click', openNowPlaying);
  $('btn-now-playing-toggle').addEventListener('click', openNowPlaying);
  $('btn-close-now-playing').addEventListener('click', closeNowPlaying);
  if ($('btn-toggle-immersive')) {
    $('btn-toggle-immersive').addEventListener('click', () => {
      state.immersiveMode = !state.immersiveMode;
      localStorage.setItem('musicbox_immersive', String(state.immersiveMode));
      applyImmersiveModeUI();
    });
  }
  if ($('btn-toggle-fullscreen')) {
    $('btn-toggle-fullscreen').addEventListener('click', toggleAppFullscreen);
  }
  function hideFxMenu() {
    $('np-fx-menu')?.classList.add('hidden');
    resetImmersiveIdleTimer();
  }

  function openFxMenuAt(x, y) {
    const menu = $('np-fx-menu');
    if (!menu) return;
    menu.classList.remove('hidden');
    const mw = menu.offsetWidth || 310;
    const mh = menu.offsetHeight || 360;
    const left = Math.max(12, Math.min(window.innerWidth - mw - 12, x));
    const top = Math.max(12, Math.min(window.innerHeight - mh - 12, y));
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
  }

  let immIdleTimer = null;
  function resetImmersiveIdleTimer() {
    const ov = $('now-playing-overlay');
    if (!ov) return;
    ov.classList.remove('immersive-idle');
    if (immIdleTimer) {
      clearTimeout(immIdleTimer);
      immIdleTimer = null;
    }
    const menuOpen = !$('np-fx-menu')?.classList.contains('hidden');
    if (ov.classList.contains('open') && state.immersiveMode && !audio.paused && !menuOpen) {
      immIdleTimer = setTimeout(() => {
        if (ov.classList.contains('open') && state.immersiveMode && !audio.paused && $('np-fx-menu')?.classList.contains('hidden')) {
          ov.classList.add('immersive-idle');
        }
      }, 3200);
    }
  }

  const nowPlayingOverlay = $('now-playing-overlay');
  if (nowPlayingOverlay) {
    ['mousemove', 'mousedown', 'touchstart'].forEach((evt) => {
      nowPlayingOverlay.addEventListener(evt, resetImmersiveIdleTimer, { passive: true });
    });
    nowPlayingOverlay.addEventListener('contextmenu', (e) => {
      if (!nowPlayingOverlay.classList.contains('open') || !state.immersiveMode) return;
      e.preventDefault();
      resetImmersiveIdleTimer();
      openFxMenuAt(e.clientX, e.clientY);
    });
  }
  document.addEventListener('click', (e) => {
    const menu = $('np-fx-menu');
    if (menu && !menu.classList.contains('hidden') && !menu.contains(e.target)) {
      hideFxMenu();
    }
  });

  if ($('np-fx-reroll')) {
    $('np-fx-reroll').addEventListener('click', () => immersiveArt.rollEffect());
  }
  if ($('np-fx-next')) {
    $('np-fx-next').addEventListener('click', () => immersiveArt.cycleNext());
  }
  if ($('np-fx-save-lock')) {
    $('np-fx-save-lock').addEventListener('click', async () => {
      const fxId = immersiveArt.getActiveId();
      const meta = immersiveArt.getCatalog().find((x) => x.id === fxId);
      await savePreferences({ immersive_change_mode: 'locked', locked_effect: fxId });
      toast(`已保存固定沉浸效果：${meta ? meta.sceneName : fxId}`);
    });
  }
  document.querySelectorAll('#np-fx-menu-modes .fx-mode-pill').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const mode = btn.dataset.mode;
      const patch = { immersive_change_mode: mode };
      if (mode === 'locked') patch.locked_effect = immersiveArt.getActiveId();
      await savePreferences(patch);
    });
  });
  if ($('np-fx-bg-select')) {
    $('np-fx-bg-select').addEventListener('change', (e) => {
      savePreferences({ immersive_bg_mode: e.target.value });
    });
  }
  if ($('np-fx-open-prefs')) {
    $('np-fx-open-prefs').addEventListener('click', () => {
      hideFxMenu();
      closeNowPlaying();
      switchView('effects');
    });
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'F11' && $('now-playing-overlay').classList.contains('open')) {
      e.preventDefault();
      toggleAppFullscreen();
    }
  });
  applyImmersiveModeUI();

  $('np-artist-link').addEventListener('click', () => {
    const track = state.queue[state.currentIndex];
    if (!track || !track.singers) return;
    closeNowPlaying();
    const primary = track.singers.split(',')[0].trim();
    if (track.singer_mid) {
      switchView('artists');
      openSingerDetail({
        singer_mid: track.singer_mid,
        singer_name: primary,
        avatar_url: `https://y.gtimg.cn/music/photo_new/T001R500x500M000${track.singer_mid}.jpg`,
      });
    } else {
      $('artist-search-input').value = primary;
      switchView('artists');
      searchArtists(primary);
    }
  });

  $('np-album-link').addEventListener('click', () => {
    const track = state.queue[state.currentIndex];
    if (!track?.album_mid) {
      toast('当前曲目暂无专辑详情 ID');
      return;
    }
    closeNowPlaying();
    switchView('artists');
    openAlbumDetail(track.album_mid);
  });

  $('btn-mini-add-playlist').addEventListener('click', () => {
    const t = state.queue[state.currentIndex];
    if (t) openAddToPlaylistModal(t);
    else toast('当前没有正在播放的歌曲');
  });
  $('np-btn-add-playlist').addEventListener('click', () => {
    const t = state.queue[state.currentIndex];
    if (t) openAddToPlaylistModal(t);
  });
  $('btn-mini-download').addEventListener('click', () => {
    const t = state.queue[state.currentIndex];
    if (t) triggerDownload(t);
    else toast('当前没有正在播放的歌曲');
  });
  $('np-btn-download').addEventListener('click', () => {
    const t = state.queue[state.currentIndex];
    if (t) triggerDownload(t);
  });
  $('np-btn-fav-artist').addEventListener('click', async () => {
    const t = state.queue[state.currentIndex];
    if (!t) return;
    const primary = (t.singers || '').split(',')[0].trim();
    if (!primary) return;
    try {
      const fa = await apiJson('/api/favorite-artists', {
        method: 'POST',
        body: JSON.stringify({
          singer_name: primary,
          singer_mid: t.singer_mid || '',
          avatar_url: t.singer_mid ? `https://y.gtimg.cn/music/photo_new/T001R500x500M000${t.singer_mid}.jpg` : t.cover_url || '',
        }),
      });
      await apiJson(`/api/favorite-artists/${fa.id}/tracks`, {
        method: 'POST',
        body: JSON.stringify({ track: t }),
      });
      toast(`已收藏歌手「${primary}」并将当前歌曲加入个人歌手歌单`);
      await Promise.all([loadFavoriteArtists(), loadUserMarkers()]);
      refreshActiveTrackHighlights();
    } catch (err) {
      toast(err.message);
    }
  });

  // Queue Drawer (with drag-and-drop reordering)
  function renderQueue() {
    $('queue-count').textContent = `${state.queue.length} 首歌曲`;
    const listEl = $('queue-list');
    listEl.innerHTML = '';
    if (!state.queue.length) {
      listEl.innerHTML = '<div class="empty-state" style="padding:36px 10px"><div class="empty-desc">播放队列为空</div></div>';
      return;
    }
    let dragFromIdx = null;
    state.queue.forEach((t, idx) => {
      const item = document.createElement('div');
      item.className = `queue-item ${idx === state.currentIndex ? 'active' : ''}`;
      item.draggable = true;
      item.innerHTML = `
        <span class="drag-handle" title="拖拽排序">⋮⋮</span>
        <div class="queue-item-meta">
          <div class="queue-item-title">${escapeHtml(t.song_name)}</div>
          <div class="queue-item-artist">${escapeHtml(t.singers)}</div>
        </div>
        <button class="icon-btn-sm" title="移除">✕</button>
      `;
      item.addEventListener('dragstart', (e) => {
        dragFromIdx = idx;
        beginDragScroll(listEl);
        item.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
      });
      item.addEventListener('dragend', () => {
        endDragScroll();
        item.classList.remove('dragging');
        listEl.querySelectorAll('.drag-over').forEach((el) => el.classList.remove('drag-over'));
      });
      item.addEventListener('dragover', (e) => {
        e.preventDefault();
        if (dragFromIdx !== null && dragFromIdx !== idx) item.classList.add('drag-over');
      });
      item.addEventListener('dragleave', () => item.classList.remove('drag-over'));
      item.addEventListener('drop', (e) => {
        e.preventDefault();
        item.classList.remove('drag-over');
        if (dragFromIdx === null || dragFromIdx === idx) return;
        const playingUid = state.queue[state.currentIndex]?.track_uid;
        const [moved] = state.queue.splice(dragFromIdx, 1);
        state.queue.splice(idx, 0, moved);
        if (playingUid) {
          state.currentIndex = state.queue.findIndex((x) => x.track_uid === playingUid);
        }
        renderQueue();
      });
      item.querySelector('.queue-item-meta').addEventListener('click', () => playAtIndex(idx));
      item.querySelector('button').addEventListener('click', (e) => {
        e.stopPropagation();
        state.queue.splice(idx, 1);
        if (idx < state.currentIndex) state.currentIndex--;
        else if (idx === state.currentIndex) {
          if (state.queue.length) playAtIndex(Math.min(idx, state.queue.length - 1));
          else {
            state.currentIndex = -1;
            audio.pause();
            audio.src = '';
            updateNowPlayingMeta(null);
          }
        }
        renderQueue();
      });
      listEl.appendChild(item);
    });
  }

  $('btn-queue-toggle').addEventListener('click', () => $('queue-drawer').classList.toggle('open'));
  $('np-btn-queue').addEventListener('click', () => $('queue-drawer').classList.toggle('open'));
  $('btn-close-queue').addEventListener('click', () => $('queue-drawer').classList.remove('open'));
  $('btn-clear-queue').addEventListener('click', () => {
    state.queue = [];
    state.currentIndex = -1;
    audio.pause();
    audio.src = '';
    updateNowPlayingMeta(null);
    renderQueue();
  });

  // -------------------------------------------------------------------------
  // Artists & Albums Explorer
  // -------------------------------------------------------------------------
  async function searchArtists(q) {
    const keyword = (q || '').trim();
    if (!keyword) return;
    const body = $('artist-explorer-body');
    body.innerHTML = '<div class="empty-state"><div class="empty-icon">⏳</div><div class="empty-title">正在查找歌手...</div></div>';
    try {
      const singers = await apiJson(`/api/artists/search?q=${encodeURIComponent(keyword)}`);
      state.artistExplorer.singers = singers;
      state.artistExplorer.selectedSinger = null;
      state.artistExplorer.selectedAlbum = null;
      state.artistExplorer.artistFilter = '';
      renderArtistSearchResults();
      commitNavState();
    } catch (err) {
      body.innerHTML = `<div class="empty-state"><div class="empty-title">查询失败</div><div class="empty-desc">${escapeHtml(err.message)}</div></div>`;
    }
  }

  $('artist-search-btn').addEventListener('click', () => searchArtists($('artist-search-input').value));
  $('artist-search-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') searchArtists($('artist-search-input').value);
  });

  function renderArtistSearchResults() {
    const body = $('artist-explorer-body');
    const singers = state.artistExplorer.singers;
    if (!singers.length) {
      body.innerHTML = '<div class="empty-state"><div class="empty-title">未找到匹配的歌手</div></div>';
      return;
    }
    body.innerHTML = '';
    const cardEntries = [];
    const grid = document.createElement('div');
    grid.className = 'card-grid';
    singers.forEach((s) => {
      const card = document.createElement('div');
      card.className = 'media-card';
      card.innerHTML = `
        <img class="media-card-img round" src="${escapeHtml(s.avatar_url)}" onerror="this.style.opacity=0.25" />
        <div class="media-card-title">${escapeHtml(s.singer_name)}</div>
        <div class="media-card-sub">专辑 ${s.album_num} 张</div>
      `;
      card.addEventListener('click', () => openSingerDetail(s));
      cardEntries.push({ card, text: String(s.singer_name || '').toLowerCase() });
      grid.appendChild(card);
    });

    const emptyNotice = document.createElement('div');
    emptyNotice.className = 'empty-state hidden';
    emptyNotice.innerHTML = '<div class="empty-title">未找到匹配的歌手</div>';

    if (singers.length > 1) {
      const toolbar = document.createElement('div');
      toolbar.className = 'sort-toolbar';
      const filterCtrl = createListFilterControl({
        initialValue: state.artistExplorer.artistFilter || '',
        placeholder: '筛选歌手名称...',
        totalCount: singers.length,
        unitLabel: '位歌手',
        onFilter: (rawVal) => {
          state.artistExplorer.artistFilter = rawVal;
          const terms = rawVal.trim().toLowerCase().split(/\s+/).filter(Boolean);
          let visible = 0;
          cardEntries.forEach(({ card, text }) => {
            const matched = !terms.length || terms.every((t) => text.includes(t));
            card.style.display = matched ? '' : 'none';
            if (matched) visible += 1;
          });
          emptyNotice.classList.toggle('hidden', visible > 0 || !singers.length);
          return visible;
        },
      });
      toolbar.appendChild(filterCtrl.wrap);
      body.appendChild(toolbar);
      if (state.artistExplorer.artistFilter) {
        filterCtrl.runFilter(state.artistExplorer.artistFilter);
      }
    }
    body.appendChild(grid);
    body.appendChild(emptyNotice);
    updateBackButtonUI();
  }

  async function openSingerDetail(singer) {
    state.artistExplorer.selectedSinger = singer;
    state.artistExplorer.selectedAlbum = null;
    state.artistExplorer.tab = 'albums';
    state.artistExplorer.songsPage = 1;
    state.artistExplorer.songsHasMore = false;
    state.artistExplorer.songsLoadingMore = false;
    state.artistExplorer.albumFilter = '';
    delete state.tableFilters['singer_songs'];
    const body = $('artist-explorer-body');
    body.innerHTML = renderSearchSkeleton('正在加载歌手专辑与热门曲目...');
    try {
      const [albums, songs] = await Promise.all([
        apiJson(`/api/artists/${encodeURIComponent(singer.singer_mid)}/albums?num=40`),
        apiJson(`/api/artists/songs?name=${encodeURIComponent(singer.singer_name)}&mid=${encodeURIComponent(singer.singer_mid)}&page=1&num=30`),
      ]);
      state.artistExplorer.albums = albums;
      state.artistExplorer.songs = songs;
      state.artistExplorer.songsHasMore = songs.length >= 15;
      renderSingerDetail();
      commitNavState();
    } catch (err) {
      body.innerHTML = `<div class="empty-state"><div class="empty-title">加载失败</div><div class="empty-desc">${escapeHtml(err.message)}</div></div>`;
    }
  }

  async function triggerLoadMoreSingerSongs() {
    const s = state.artistExplorer.selectedSinger;
    if (!s || state.artistExplorer.songsLoadingMore || !state.artistExplorer.songsHasMore) return;
    state.artistExplorer.songsLoadingMore = true;
    const prevScroll = viewsContainerEl.scrollTop;
    renderSingerDetail();
    viewsContainerEl.scrollTop = prevScroll;
    try {
      state.artistExplorer.songsPage += 1;
      const extra = await apiJson(
        `/api/artists/songs?name=${encodeURIComponent(s.singer_name)}&mid=${encodeURIComponent(s.singer_mid || '')}&page=${state.artistExplorer.songsPage}&num=30`
      );
      const seen = new Set(state.artistExplorer.songs.map((x) => x.track_uid));
      extra.forEach((x) => {
        if (!seen.has(x.track_uid)) {
          seen.add(x.track_uid);
          state.artistExplorer.songs.push(x);
        }
      });
      state.artistExplorer.songsHasMore = extra.length >= 15;
    } catch (err) {
      toast(err.message);
    } finally {
      state.artistExplorer.songsLoadingMore = false;
      const curScroll = viewsContainerEl.scrollTop;
      renderSingerDetail();
      viewsContainerEl.scrollTop = curScroll;
    }
  }

  function renderSingerDetail() {
    const { selectedSinger: s, albums, songs, tab } = state.artistExplorer;
    const body = $('artist-explorer-body');
    body.innerHTML = `
      <div id="singer-back-slot"></div>
      <div class="hero-banner">
        <img class="hero-cover round" src="${escapeHtml(s.avatar_url)}" onerror="this.style.opacity=0.25" />
        <div class="hero-info">
          <div class="hero-kicker">歌手主页</div>
          <div class="hero-title">${escapeHtml(s.singer_name)}</div>
          <div class="hero-meta">共 ${albums.length} 张专辑 · ${songs.length} 首热门曲目</div>
          <div class="hero-actions">
            <button class="btn-primary btn-sm" id="btn-singer-play-hot">▶ 播放热门曲目</button>
            <button class="btn-ghost btn-sm" id="btn-singer-add-fav">★ 添加到收藏歌手</button>
          </div>
        </div>
      </div>
      <div class="tab-bar">
        <button class="tab-btn ${tab === 'albums' ? 'active' : ''}" data-tab="albums">全部专辑 (${albums.length})</button>
        <button class="tab-btn ${tab === 'songs' ? 'active' : ''}" data-tab="songs">热门歌曲 (${songs.length})</button>
      </div>
      <div id="singer-tab-content"></div>
    `;
    const backSlot = $('singer-back-slot');
    if (backSlot && (state.artistExplorer.singers.length || state.navHistory.length)) {
      backSlot.appendChild(createDetailBackBar('返回歌手列表'));
    }

    $('btn-singer-play-hot').addEventListener('click', () => {
      const list = sortTrackList(songs, state.tableSorts['singer_songs']);
      playFromList(list, 0);
    });
    $('btn-singer-add-fav').addEventListener('click', async () => {
      try {
        await apiJson('/api/favorite-artists', {
          method: 'POST',
          body: JSON.stringify({
            singer_name: s.singer_name,
            singer_mid: s.singer_mid,
            avatar_url: s.avatar_url,
            album_count: albums.length || s.album_num || 0,
          }),
        });
        toast(`已将「${s.singer_name}」添加到我的收藏歌手`);
        loadFavoriteArtists();
      } catch (err) {
        toast(err.message);
      }
    });

    body.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.artistExplorer.tab = btn.dataset.tab;
        renderSingerDetail();
      });
    });

    const tabContent = $('singer-tab-content');
    if (tab === 'albums') {
      if (!albums.length) {
        tabContent.innerHTML = '<div class="empty-state"><div class="empty-title">暂无专辑信息</div></div>';
        return;
      }
      const sortBar = document.createElement('div');
      sortBar.className = 'sort-toolbar';
      sortBar.innerHTML = `
        <div class="sort-controls">
          <span class="sort-label">专辑排序:</span>
          <select class="sort-select" id="album-sort-select">
            <option value="default">默认顺序</option>
            <option value="date_desc">发行时间 最新优先</option>
            <option value="date_asc">发行时间 最早优先</option>
            <option value="name_asc">专辑名称 A → Z</option>
          </select>
        </div>
        <div class="sort-controls"></div>
      `;
      const alSel = sortBar.querySelector('#album-sort-select');
      alSel.value = state.artistExplorer.albumSort || 'default';
      alSel.addEventListener('change', () => {
        state.artistExplorer.albumSort = alSel.value;
        renderSingerDetail();
      });

      const sortedAlbums = albums.slice();
      if (alSel.value === 'date_desc') {
        sortedAlbums.sort((a, b) => String(b.publish_date || '').localeCompare(String(a.publish_date || '')));
      } else if (alSel.value === 'date_asc') {
        sortedAlbums.sort((a, b) => String(a.publish_date || '').localeCompare(String(b.publish_date || '')));
      } else if (alSel.value === 'name_asc') {
        sortedAlbums.sort((a, b) => String(a.album_name || '').localeCompare(String(b.album_name || ''), 'zh-Hans-CN'));
      }

      const grid = document.createElement('div');
      grid.className = 'card-grid';
      const albumCards = [];
      sortedAlbums.forEach((al) => {
        const card = document.createElement('div');
        card.className = 'media-card';
        card.innerHTML = `
          <img class="media-card-img" src="${escapeHtml(al.cover_url)}" loading="lazy" onerror="this.style.opacity=0.25" />
          <div class="media-card-title" title="${escapeHtml(al.album_name)}">${escapeHtml(al.album_name)}</div>
          <div class="media-card-sub">${escapeHtml(al.publish_date || al.album_type || '')}</div>
        `;
        card.addEventListener('click', () => openAlbumDetail(al.album_mid));
        albumCards.push({
          card,
          text: `${al.album_name || ''} ${al.publish_date || ''} ${al.album_type || ''}`.toLowerCase(),
        });
        grid.appendChild(card);
      });

      const albumEmptyEl = document.createElement('div');
      albumEmptyEl.className = 'empty-state hidden';
      albumEmptyEl.innerHTML = '<div class="empty-title">未找到匹配的专辑</div><div class="empty-desc">试试更换专辑名称或发行年份关键词</div>';

      const albumFilterCtrl = createListFilterControl({
        initialValue: state.artistExplorer.albumFilter || '',
        placeholder: '在专辑列表中搜索名称 / 年份...',
        totalCount: sortedAlbums.length,
        unitLabel: '张',
        inputId: 'album-filter-input',
        onFilter: (rawVal) => {
          state.artistExplorer.albumFilter = rawVal;
          const terms = rawVal.trim().toLowerCase().split(/\s+/).filter(Boolean);
          let visible = 0;
          albumCards.forEach(({ card, text }) => {
            const matched = !terms.length || terms.every((t) => text.includes(t));
            card.style.display = matched ? '' : 'none';
            if (matched) visible += 1;
          });
          albumEmptyEl.classList.toggle('hidden', visible > 0 || !sortedAlbums.length);
          return visible;
        },
      });
      sortBar.querySelectorAll('.sort-controls')[1].appendChild(albumFilterCtrl.wrap);

      tabContent.appendChild(sortBar);
      tabContent.appendChild(grid);
      tabContent.appendChild(albumEmptyEl);
      if (state.artistExplorer.albumFilter) {
        albumFilterCtrl.runFilter(state.artistExplorer.albumFilter);
      }
    } else {
      tabContent.appendChild(
        buildTrackTable(songs, {
          listId: 'singer_songs',
          showSource: false,
          rerender: renderSingerDetail,
          filterPlaceholder: '在热门歌曲中二次搜索歌名 / 专辑...',
        })
      );
      renderLoadMoreFooter(tabContent, {
        loading: state.artistExplorer.songsLoadingMore,
        loadingText: '正在加载更多音乐...',
        hasMore: state.artistExplorer.songsHasMore,
        observerKey: 'singer',
        onLoadMore: triggerLoadMoreSingerSongs,
      });
    }
    updateBackButtonUI();
  }

  async function openAlbumDetail(albumMid) {
    const body = $('artist-explorer-body');
    body.innerHTML = '<div class="empty-state"><div class="empty-icon">⏳</div><div class="empty-title">正在加载专辑曲目...</div></div>';
    delete state.tableFilters['album_detail'];
    try {
      const album = await apiJson(`/api/albums/${encodeURIComponent(albumMid)}`);
      state.artistExplorer.selectedAlbum = album;
      renderAlbumDetail(album);
      commitNavState();
    } catch (err) {
      body.innerHTML = `<div class="empty-state"><div class="empty-title">加载专辑失败</div><div class="empty-desc">${escapeHtml(err.message)}</div></div>`;
    }
  }

  function renderAlbumDetail(album) {
    const body = $('artist-explorer-body');
    const tracks = album.tracks || [];
    body.innerHTML = `
      <div id="album-back-slot"></div>
      <div class="hero-banner">
        <img class="hero-cover" src="${escapeHtml(album.cover_url)}" onerror="this.style.opacity=0.25" />
        <div class="hero-info">
          <div class="hero-kicker">专辑详情</div>
          <div class="hero-title">${escapeHtml(album.album_name || '未知专辑')}</div>
          <div class="hero-meta">${escapeHtml(album.singer_name || '')} · 发行于 ${escapeHtml(album.publish_date || '未知')} · 共 ${tracks.length} 首</div>
          <div class="hero-actions">
            <button class="btn-primary btn-sm" id="btn-album-play-all">▶ 播放整张专辑</button>
            <button class="btn-ghost btn-sm" id="btn-album-add-pl">＋ 整张加入歌单</button>
            <button class="btn-ghost btn-sm" id="btn-album-dl-all">↓ 批量下载专辑</button>
          </div>
        </div>
      </div>
      <div id="album-tracks-wrap"></div>
    `;
    const albumBackSlot = $('album-back-slot');
    if (albumBackSlot && (state.artistExplorer.selectedSinger || state.navHistory.length)) {
      albumBackSlot.appendChild(createDetailBackBar('返回歌手专辑'));
    }
    $('btn-album-play-all').addEventListener('click', () => {
      const list = sortTrackList(tracks, state.tableSorts['album_detail']);
      playFromList(list, 0);
    });
    $('btn-album-add-pl').addEventListener('click', () => openAddToPlaylistModal(tracks));
    $('btn-album-dl-all').addEventListener('click', () => triggerBatchDownload(tracks));
    $('album-tracks-wrap').appendChild(
      buildTrackTable(tracks, {
        listId: 'album_detail',
        showSource: false,
        rerender: () => renderAlbumDetail(album),
        filterPlaceholder: '在当前专辑曲目内筛选...',
      })
    );
    updateBackButtonUI();
  }

  // -------------------------------------------------------------------------
  // Favorite Artists & Curated Personal Artist Playlists
  // -------------------------------------------------------------------------
  async function loadFavoriteArtists() {
    state.favoriteArtists = await apiJson('/api/favorite-artists');
    if ($('view-favorites').classList.contains('active')) {
      if (state.activeFavArtistId) {
        const stillExists = state.favoriteArtists.find((a) => a.id === state.activeFavArtistId);
        if (stillExists) {
          openFavoriteArtistDetail(state.activeFavArtistId);
          return;
        }
        state.activeFavArtistId = null;
      }
      renderFavoriteArtistsHome();
    }
  }

  function renderFavoriteArtistsHome() {
    state.activeFavArtistId = null;
    const sel = $('fav-artist-sort-select');
    if (sel) sel.value = state.favArtistSort || 'custom';
    const body = $('favorite-artists-body');
    if (!state.favoriteArtists.length) {
      body.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">★</div>
          <div class="empty-title">还没有添加收藏歌手</div>
          <div class="empty-desc">在上方输入歌手名字即可创建你的收藏歌手，并自选 TA 的歌曲组成专属歌单</div>
        </div>`;
      return;
    }
    const mode = state.favArtistSort || 'custom';
    const list = state.favoriteArtists.slice();
    if (mode === 'name_asc') {
      list.sort((a, b) => String(a.singer_name || '').localeCompare(String(b.singer_name || ''), 'zh-Hans-CN'));
    } else if (mode === 'count_desc') {
      list.sort((a, b) => (b.track_count || 0) - (a.track_count || 0));
    }

    const grid = document.createElement('div');
    grid.className = 'card-grid';
    let dragArtistId = null;
    list.forEach((fa) => {
      const card = document.createElement('div');
      card.className = 'media-card';
      if (mode === 'custom') card.draggable = true;
      card.innerHTML = `
        <img class="media-card-img round" src="${escapeHtml(fa.avatar_url)}" onerror="this.style.opacity=0.25" />
        <div class="media-card-title">${escapeHtml(fa.singer_name)}</div>
        <div class="media-card-sub">个人精选 ${fa.track_count} 首</div>
      `;
      if (mode === 'custom') {
        card.addEventListener('dragstart', (e) => {
          dragArtistId = fa.id;
          beginDragScroll(viewsContainerEl);
          card.classList.add('dragging');
          e.dataTransfer.effectAllowed = 'move';
        });
        card.addEventListener('dragend', () => {
          endDragScroll();
          card.classList.remove('dragging');
          grid.querySelectorAll('.drag-over').forEach((el) => el.classList.remove('drag-over'));
        });
        card.addEventListener('dragover', (e) => {
          e.preventDefault();
          if (dragArtistId !== null && dragArtistId !== fa.id) card.classList.add('drag-over');
        });
        card.addEventListener('dragleave', () => card.classList.remove('drag-over'));
        card.addEventListener('drop', async (e) => {
          e.preventDefault();
          card.classList.remove('drag-over');
          if (dragArtistId === null || dragArtistId === fa.id) return;
          const ids = state.favoriteArtists.map((x) => x.id);
          const fromIdx = ids.indexOf(dragArtistId);
          const toIdx = ids.indexOf(fa.id);
          if (fromIdx < 0 || toIdx < 0) return;
          const [moved] = ids.splice(fromIdx, 1);
          ids.splice(toIdx, 0, moved);
          state.favoriteArtists = await apiJson('/api/favorite-artists/reorder', {
            method: 'POST',
            body: JSON.stringify({ ordered_ids: ids }),
          });
          renderFavoriteArtistsHome();
        });
      }
      card.addEventListener('click', () => openFavoriteArtistDetail(fa.id));
      grid.appendChild(card);
    });
    body.innerHTML = '';
    body.appendChild(grid);
  }

  if ($('fav-artist-sort-select')) {
    $('fav-artist-sort-select').addEventListener('change', (e) => {
      state.favArtistSort = e.target.value;
      renderFavoriteArtistsHome();
    });
  }

  async function quickAddFavoriteArtist(name) {
    const q = (name || '').trim();
    if (!q) return;
    try {
      const matches = await apiJson(`/api/artists/search?q=${encodeURIComponent(q)}`);
      let payload = { singer_name: q, singer_mid: '', avatar_url: '', album_count: 0 };
      if (matches.length) {
        payload = {
          singer_name: matches[0].singer_name,
          singer_mid: matches[0].singer_mid,
          avatar_url: matches[0].avatar_url,
          album_count: matches[0].album_num || 0,
        };
      }
      const created = await apiJson('/api/favorite-artists', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      $('fav-artist-add-input').value = '';
      toast(`已创建收藏歌手「${created.singer_name}」，现在可以挑选喜欢的歌曲`);
      await loadFavoriteArtists();
      openFavoriteArtistDetail(created.id, true);
    } catch (err) {
      toast(err.message);
    }
  }

  $('fav-artist-add-btn').addEventListener('click', () => quickAddFavoriteArtist($('fav-artist-add-input').value));
  $('fav-artist-add-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') quickAddFavoriteArtist($('fav-artist-add-input').value);
  });

  function stopFavPickerStream() {
    if (state.favPicker.es) {
      state.favPicker.es.close();
      state.favPicker.es = null;
    }
    if (state.favPicker.raf) {
      cancelAnimationFrame(state.favPicker.raf);
      state.favPicker.raf = null;
    }
    state.favPicker.active = false;
    state.favPicker.loadingMore = false;
    disconnectAutoLoadObserver('picker');
  }

  function scheduleRenderFavPicker() {
    if (state.favPicker.raf) return;
    state.favPicker.raf = requestAnimationFrame(() => {
      state.favPicker.raf = null;
      if (state.favPicker.renderFn) state.favPicker.renderFn();
    });
  }

  function startFavPickerStream(append = false) {
    const fp = state.favPicker;
    const artist = fp.artist;
    if (!artist) return;

    if (fp.es) {
      fp.es.close();
      fp.es = null;
    }
    if (!append) {
      fp.songs = [];
      fp.seenUids = new Set();
      fp.page = 1;
      fp.hasMore = false;
      fp.loadingMore = false;
    } else {
      fp.page += 1;
      fp.loadingMore = true;
    }
    fp.active = true;

    const sourcesParam = encodeURIComponent(Array.from(state.selectedSources).join(','));
    const url =
      `/api/search?q=${encodeURIComponent(artist.singer_name)}&sources=${sourcesParam}&page=${fp.page}` +
      `&singer_mid=${encodeURIComponent(artist.singer_mid || '')}&singer_name=${encodeURIComponent(artist.singer_name)}`;
    const es = new EventSource(url);
    fp.es = es;
    if (fp.renderFn) fp.renderFn();

    es.addEventListener('result', (ev) => {
      if (state.favPicker.es !== es) return;
      const track = JSON.parse(ev.data);
      if (!fp.seenUids.has(track.track_uid)) {
        fp.seenUids.add(track.track_uid);
        fp.songs.push(track);
      }
      scheduleRenderFavPicker();
    });

    es.addEventListener('done', (ev) => {
      if (state.favPicker.es !== es) return;
      const info = JSON.parse(ev.data);
      fp.hasMore = Boolean(info.has_more);
      fp.loadingMore = false;
      fp.active = false;
      es.close();
      fp.es = null;
      if (fp.renderFn) fp.renderFn();
    });

    es.onerror = () => {
      if (state.favPicker.es !== es) return;
      fp.loadingMore = false;
      fp.active = false;
      es.close();
      fp.es = null;
      if (fp.renderFn) fp.renderFn();
    };
  }

  function triggerLoadMoreFavPicker() {
    const fp = state.favPicker;
    if (!fp.hasMore || fp.es || fp.loadingMore || !fp.artist) return;
    startFavPickerStream(true);
  }

  async function openFavoriteArtistDetail(artistId, autoOpenPicker = false, preservePicker = false, opts = {}) {
    const prevScroll = preservePicker ? viewsContainerEl.scrollTop : 0;
    const isSameArtist = state.favPicker.artistId === artistId;
    if (!preservePicker || !isSameArtist) {
      stopFavPickerStream();
      delete state.tableFilters[`fav_artist_${artistId}`];
      delete state.tableFilters['fav_picker'];
      state.favPicker = {
        artistId,
        artist: null,
        tab: autoOpenPicker ? 'pick' : 'curated',
        songs: [],
        seenUids: new Set(),
        page: 1,
        hasMore: false,
        loadingMore: false,
        active: false,
        es: null,
        raf: null,
        curated: [],
        renderFn: null,
      };
    }

    state.activeFavArtistId = artistId;
    if (state.activeView !== 'favorites') {
      switchView('favorites', { fromBack: opts.fromBack, skipFavReload: true });
    } else {
      commitNavState();
    }
    const body = $('favorite-artists-body');
    const artist = await apiJson(`/api/favorite-artists/${artistId}`);
    const curated = artist.tracks || [];
    state.favPicker.artist = artist;
    state.favPicker.curated = curated;

    body.innerHTML = `
      <div id="fa-back-slot"></div>
      <div class="hero-banner">
        <img class="hero-cover round" src="${escapeHtml(artist.avatar_url)}" onerror="this.style.opacity=0.25" />
        <div class="hero-info">
          <div class="hero-kicker">收藏歌手专属歌单</div>
          <div class="hero-title">${escapeHtml(artist.singer_name)}</div>
          <div class="hero-meta">已精选 ${curated.length} 首喜欢曲目</div>
          <div class="hero-actions">
            <button class="btn-primary btn-sm" id="btn-fa-play-all">▶ 播放歌手歌单</button>
            <button class="btn-ghost btn-sm" id="btn-fa-pick-songs">♪ 挑选喜欢的歌曲</button>
            <button class="btn-ghost btn-sm" id="btn-fa-view-albums">查看 TA 的专辑</button>
            <button class="btn-ghost btn-sm" id="btn-fa-dl-all">↓ 批量下载</button>
            <button class="btn-ghost btn-sm" id="btn-fa-share">🔗 分享歌单</button>
            <button class="btn-danger btn-sm" id="btn-fa-delete">删除歌手</button>
          </div>
        </div>
      </div>
      <div class="tab-bar">
        <button class="tab-btn active" id="fa-tab-curated">个人歌手歌单 (${curated.length})</button>
        <button class="tab-btn" id="fa-tab-pick">从歌手曲库自选</button>
      </div>
      <div id="fa-content"></div>
    `;

    const faBackSlot = $('fa-back-slot');
    if (faBackSlot) {
      faBackSlot.appendChild(
        createDetailBackBar('返回收藏歌手', () => {
          stopFavPickerStream();
          state.activeFavArtistId = null;
          renderFavoriteArtistsHome();
          commitNavState();
        })
      );
    }
    $('btn-fa-play-all').addEventListener('click', () => {
      if (!curated.length) toast('还没有挑选歌曲，请点击「挑选喜欢的歌曲」');
      else playFromList(sortTrackList(curated, state.tableSorts[`fav_artist_${artistId}`]), 0);
    });
    $('btn-fa-dl-all').addEventListener('click', () => triggerBatchDownload(curated));
    $('btn-fa-share').addEventListener('click', () => {
      if (!curated.length) toast('该收藏歌手歌单暂无歌曲可分享');
      else openShareModal({ title: `${artist.singer_name} · 收藏歌手精选`, subtitle: '收藏歌手专属歌单', tracks: curated });
    });
    $('btn-fa-view-albums').addEventListener('click', () => {
      stopFavPickerStream();
      switchView('artists');
      if (artist.singer_mid) {
        openSingerDetail({
          singer_mid: artist.singer_mid,
          singer_name: artist.singer_name,
          avatar_url: artist.avatar_url,
        });
      } else {
        $('artist-search-input').value = artist.singer_name;
        searchArtists(artist.singer_name);
      }
    });
    $('btn-fa-delete').addEventListener('click', async () => {
      stopFavPickerStream();
      await apiJson(`/api/favorite-artists/${artistId}`, { method: 'DELETE' });
      toast(`已移除收藏歌手「${artist.singer_name}」`);
      state.activeFavArtistId = null;
      loadFavoriteArtists();
    });

    const showCurated = () => {
      state.favPicker.tab = 'curated';
      disconnectAutoLoadObserver('picker');
      $('fa-tab-curated').classList.add('active');
      $('fa-tab-pick').classList.remove('active');
      const wrap = $('fa-content');
      if (!wrap) return;
      wrap.innerHTML = '';
      if (!curated.length) {
        wrap.innerHTML = '<div class="empty-state"><div class="empty-title">个人歌手歌单还是空的</div><div class="empty-desc">点击「挑选喜欢的歌曲」标签，自由勾选你最爱的作品</div></div>';
        return;
      }
      wrap.appendChild(
        buildTrackTable(curated, {
          listId: `fav_artist_${artistId}`,
          showSource: false,
          rerender: showCurated,
          onReorder: async (orderedUids) => {
            const updated = await apiJson(`/api/favorite-artists/${artistId}/reorder`, {
              method: 'POST',
              body: JSON.stringify({ ordered_uids: orderedUids }),
            });
            curated.splice(0, curated.length, ...(updated.tracks || []));
            showCurated();
          },
          onPersistSort: async (orderedUids) => {
            const updated = await apiJson(`/api/favorite-artists/${artistId}/reorder`, {
              method: 'POST',
              body: JSON.stringify({ ordered_uids: orderedUids }),
            });
            curated.splice(0, curated.length, ...(updated.tracks || []));
            showCurated();
          },
          onRemove: async (t) => {
            await apiJson(`/api/favorite-artists/${artistId}/tracks/remove`, {
              method: 'POST',
              body: JSON.stringify({ track_uid: t.track_uid }),
            });
            await loadUserMarkers();
            openFavoriteArtistDetail(artistId, false, true);
          },
        })
      );
    };

    const renderPickerList = () => {
      if (state.activeFavArtistId !== artistId || state.favPicker.tab !== 'pick') return;
      const wrap = $('fa-content');
      if (!wrap) return;
      const fp = state.favPicker;
      if (!fp.songs.length) {
        wrap.innerHTML = (fp.active || fp.es)
          ? renderSearchSkeleton('正在检索歌手曲库与音源，请稍候...')
          : '<div class="empty-state"><div class="empty-icon">🎧</div><div class="empty-title">暂未检索到该歌手曲目</div><div class="empty-desc">可尝试切换顶部音源后重新打开</div></div>';
        return;
      }
      const keepScroll = viewsContainerEl.scrollTop;
      const likedUids = new Set(curated.map((t) => t.track_uid));
      wrap.innerHTML = '';
      wrap.appendChild(
        buildTrackTable(fp.songs, {
          listId: `fav_picker_${artistId}`,
          showSource: true,
          favoriteArtistId: artistId,
          likedUids,
          rerender: renderPickerList,
          onToggleArtistPick: async (track, wasPicked) => {
            if (wasPicked) {
              await apiJson(`/api/favorite-artists/${artistId}/tracks/remove`, {
                method: 'POST',
                body: JSON.stringify({ track_uid: track.track_uid }),
              });
              toast(`已从「${artist.singer_name}」歌单移除《${track.song_name}》`);
            } else {
              await apiJson(`/api/favorite-artists/${artistId}/tracks`, {
                method: 'POST',
                body: JSON.stringify({ track }),
              });
              toast(`已添加《${track.song_name}》到「${artist.singer_name}」个人歌单`);
            }
            const [updatedFa] = await Promise.all([
              apiJson(`/api/favorite-artists/${artistId}`),
              loadUserMarkers(),
            ]);
            curated.splice(0, curated.length, ...(updatedFa.tracks || []));
            $('fa-tab-curated').textContent = `个人歌手歌单 (${curated.length})`;
            const metaEl = body.querySelector('.hero-meta');
            if (metaEl) metaEl.textContent = `已精选 ${curated.length} 首喜欢曲目`;
            renderPickerList();
          },
        })
      );
      renderLoadMoreFooter(wrap, {
        loading: fp.loadingMore || fp.active || Boolean(fp.es),
        loadingText: fp.loadingMore ? '正在加载更多音乐...' : '正在继续检索更多歌曲...',
        hasMore: fp.hasMore,
        observerKey: 'picker',
        sentinelId: 'picker-load-sentinel',
        onLoadMore: triggerLoadMoreFavPicker,
      });
      if (keepScroll > 0) viewsContainerEl.scrollTop = keepScroll;
    };
    state.favPicker.renderFn = renderPickerList;

    const showPicker = () => {
      state.favPicker.tab = 'pick';
      $('fa-tab-pick').classList.add('active');
      $('fa-tab-curated').classList.remove('active');
      if (state.favPicker.songs.length || state.favPicker.active || state.favPicker.es) {
        renderPickerList();
        return;
      }
      startFavPickerStream(false);
    };

    $('fa-tab-curated').addEventListener('click', showCurated);
    $('fa-tab-pick').addEventListener('click', showPicker);
    $('btn-fa-pick-songs').addEventListener('click', showPicker);

    if (autoOpenPicker || state.favPicker.tab === 'pick') {
      showPicker();
      if (preservePicker && prevScroll > 0) viewsContainerEl.scrollTop = prevScroll;
    } else {
      showCurated();
      if (preservePicker && prevScroll > 0) viewsContainerEl.scrollTop = prevScroll;
    }
  }

  // -------------------------------------------------------------------------
  // Custom Playlists
  // -------------------------------------------------------------------------
  async function loadPlaylists() {
    state.playlists = await apiJson('/api/playlists');
    renderSidebarPlaylists();
  }

  function renderSidebarPlaylists() {
    const wrap = $('sidebar-playlists');
    wrap.innerHTML = '';
    const likedId = state.markers.likedPlaylistId || 1;
    const likedPl = state.playlists.find((p) => p.id === likedId);
    if ($('liked-count-badge')) {
      $('liked-count-badge').textContent = likedPl ? likedPl.track_count : state.markers.likedUids.size;
    }
    if ($('nav-my-likes')) {
      $('nav-my-likes').classList.toggle(
        'active',
        state.activePlaylistId === likedId && $('view-playlist').classList.contains('active')
      );
    }

    const mode = state.playlistSort || 'custom';
    const sortBtn = $('btn-sort-playlists');
    if (sortBtn) {
      const labelMap = {
        custom: '当前：自定义顺序（支持拖拽排序，点击切换）',
        name_asc: '当前：按歌单名称 A→Z（点击切换）',
        count_desc: '当前：按歌曲数量由多到少（点击切换）',
      };
      sortBtn.title = labelMap[mode] || '切换歌单排序';
    }
    const list = state.playlists.filter((p) => p.id !== likedId);
    if (mode === 'name_asc') {
      list.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'zh-Hans-CN'));
    } else if (mode === 'count_desc') {
      list.sort((a, b) => (b.track_count || 0) - (a.track_count || 0));
    }

    let dragPlId = null;
    list.forEach((pl) => {
      const btn = document.createElement('button');
      btn.className = `playlist-nav-item ${state.activePlaylistId === pl.id && $('view-playlist').classList.contains('active') ? 'active' : ''}`;
      if (mode === 'custom') btn.draggable = true;
      btn.innerHTML = `<span class="playlist-nav-name">♫ ${escapeHtml(pl.name)}</span><span class="nav-badge">${pl.track_count}</span>`;
      if (mode === 'custom') {
        btn.addEventListener('dragstart', (e) => {
          dragPlId = pl.id;
          beginDragScroll(wrap);
          btn.classList.add('dragging');
          e.dataTransfer.effectAllowed = 'move';
        });
        btn.addEventListener('dragend', () => {
          endDragScroll();
          btn.classList.remove('dragging');
          wrap.querySelectorAll('.drag-over').forEach((el) => el.classList.remove('drag-over'));
        });
        btn.addEventListener('dragover', (e) => {
          e.preventDefault();
          if (dragPlId !== null && dragPlId !== pl.id) btn.classList.add('drag-over');
        });
        btn.addEventListener('dragleave', () => btn.classList.remove('drag-over'));
        btn.addEventListener('drop', async (e) => {
          e.preventDefault();
          btn.classList.remove('drag-over');
          if (dragPlId === null || dragPlId === pl.id) return;
          const ids = state.playlists.map((x) => x.id);
          const fromIdx = ids.indexOf(dragPlId);
          const toIdx = ids.indexOf(pl.id);
          if (fromIdx < 0 || toIdx < 0) return;
          const [moved] = ids.splice(fromIdx, 1);
          ids.splice(toIdx, 0, moved);
          state.playlists = await apiJson('/api/playlists/reorder', {
            method: 'POST',
            body: JSON.stringify({ ordered_ids: ids }),
          });
          renderSidebarPlaylists();
        });
      }
      btn.addEventListener('click', () => openPlaylistView(pl.id));
      wrap.appendChild(btn);
    });
  }

  if ($('btn-sort-playlists')) {
    $('btn-sort-playlists').addEventListener('click', () => {
      const order = ['custom', 'name_asc', 'count_desc'];
      const next = order[(order.indexOf(state.playlistSort || 'custom') + 1) % order.length];
      state.playlistSort = next;
      const tipMap = {
        custom: '歌单排序：自定义顺序（支持拖拽）',
        name_asc: '歌单排序：按名称 A → Z',
        count_desc: '歌单排序：按曲目数由多到少',
      };
      toast(tipMap[next]);
      renderSidebarPlaylists();
    });
  }

  if ($('nav-my-likes')) {
    $('nav-my-likes').addEventListener('click', () => openPlaylistView(state.markers.likedPlaylistId || 1));
  }
  if ($('btn-import-playlist')) {
    $('btn-import-playlist').addEventListener('click', openImportPlaylistModal);
  }

  async function openPlaylistView(playlistId, opts = {}) {
    state.activePlaylistId = playlistId;
    switchView('playlist', opts);
    renderSidebarPlaylists();
    const pl = await apiJson(`/api/playlists/${playlistId}`);
    const tracks = pl.tracks || [];
    const isLikedList = playlistId === (state.markers.likedPlaylistId || 1);
    const body = $('playlist-detail-body');

    body.innerHTML = `
      <div class="hero-banner">
        ${pl.display_cover ? `<img class="hero-cover" src="${escapeHtml(pl.display_cover)}" />` : `<div class="hero-cover cover-placeholder">${isLikedList ? '♥' : '♫'}</div>`}
        <div class="hero-info">
          <div class="hero-kicker">${isLikedList ? '我的喜好' : '自建歌单'}</div>
          <div class="hero-title">${escapeHtml(isLikedList ? '我的喜好' : pl.name)}</div>
          <div class="hero-meta">${escapeHtml(pl.description || '我的专属音乐合集')} · 共 ${tracks.length} 首歌曲</div>
          <div class="hero-actions">
            <button class="btn-primary btn-sm" id="btn-pl-play-all">▶ 播放全部</button>
            <button class="btn-ghost btn-sm" id="btn-pl-dl-all">↓ 批量下载</button>
            <button class="btn-ghost btn-sm" id="btn-pl-share">🔗 分享歌单</button>
            ${isLikedList ? '' : '<button class="btn-ghost btn-sm" id="btn-pl-rename">✎ 重命名</button><button class="btn-danger btn-sm" id="btn-pl-delete">删除歌单</button>'}
          </div>
        </div>
      </div>
      <div id="pl-tracks-wrap"></div>
    `;

    $('btn-pl-play-all').addEventListener('click', () => {
      if (!tracks.length) toast('歌单中还没有歌曲');
      else playFromList(sortTrackList(tracks, state.tableSorts[`playlist_${playlistId}`]), 0);
    });
    $('btn-pl-dl-all').addEventListener('click', () => triggerBatchDownload(tracks));
    $('btn-pl-share').addEventListener('click', () => {
      if (!tracks.length) toast('歌单暂无歌曲可分享');
      else openShareModal({ title: isLikedList ? '我的喜好' : pl.name, subtitle: isLikedList ? '我的喜好歌单' : '自建歌单', tracks });
    });
    if ($('btn-pl-rename')) $('btn-pl-rename').addEventListener('click', () => openPlaylistFormModal(pl));
    if ($('btn-pl-delete')) {
      $('btn-pl-delete').addEventListener('click', async () => {
        await apiJson(`/api/playlists/${playlistId}`, { method: 'DELETE' });
        toast(`已删除歌单「${pl.name}」`);
        state.activePlaylistId = null;
        await loadPlaylists();
        switchView('search');
      });
    }

    const wrap = $('pl-tracks-wrap');
    if (!tracks.length) {
      wrap.innerHTML = '<div class="empty-state"><div class="empty-title">歌单暂无歌曲</div><div class="empty-desc">在搜索、歌手专辑或本地乐库中点击「＋歌单」即可添加</div></div>';
    } else {
      const rerenderPl = () => openPlaylistView(playlistId);
      wrap.appendChild(
        buildTrackTable(tracks, {
          listId: `playlist_${playlistId}`,
          showSource: true,
          rerender: rerenderPl,
          onReorder: async (orderedUids) => {
            await apiJson(`/api/playlists/${playlistId}/reorder`, {
              method: 'POST',
              body: JSON.stringify({ ordered_uids: orderedUids }),
            });
            rerenderPl();
          },
          onPersistSort: async (orderedUids) => {
            await apiJson(`/api/playlists/${playlistId}/reorder`, {
              method: 'POST',
              body: JSON.stringify({ ordered_uids: orderedUids }),
            });
            rerenderPl();
          },
          onRemove: async (t) => {
            await apiJson(`/api/playlists/${playlistId}/tracks/remove`, {
              method: 'POST',
              body: JSON.stringify({ track_uid: t.track_uid }),
            });
            await Promise.all([loadPlaylists(), loadUserMarkers()]);
            openPlaylistView(playlistId);
          },
        })
      );
    }
  }

  function openPlaylistFormModal(existing = null) {
    openModal({
      title: existing ? '编辑歌单' : '新建歌单',
      bodyHtml: `
        <div class="form-field">
          <label>歌单名称</label>
          <input id="modal-pl-name" type="text" value="${escapeHtml(existing?.name || '')}" placeholder="例如：深夜轻音乐、跑步歌单..." />
        </div>
        <div class="form-field">
          <label>歌单简介（可选）</label>
          <input id="modal-pl-desc" type="text" value="${escapeHtml(existing?.description || '')}" placeholder="记录此刻心情..." />
        </div>
      `,
      confirmText: existing ? '保存' : '创建',
      onConfirm: async () => {
        const name = $('modal-pl-name').value.trim();
        const description = $('modal-pl-desc').value.trim();
        if (!name) {
          toast('请输入歌单名称');
          return false;
        }
        if (existing) {
          await apiJson(`/api/playlists/${existing.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ name, description }),
          });
          await loadPlaylists();
          openPlaylistView(existing.id);
        } else {
          const created = await apiJson('/api/playlists', {
            method: 'POST',
            body: JSON.stringify({ name, description }),
          });
          await loadPlaylists();
          openPlaylistView(created.id);
        }
        return true;
      },
    });
  }

  $('btn-new-playlist').addEventListener('click', () => openPlaylistFormModal());

  function openAddToPlaylistModal(trackOrTracks) {
    const isArray = Array.isArray(trackOrTracks);
    if (isArray && !trackOrTracks.length) {
      toast('没有可添加的歌曲');
      return;
    }
    const itemsHtml = state.playlists
      .map(
        (pl) => `
      <div class="pick-item">
        <div>
          <div style="font-weight:600">♫ ${escapeHtml(pl.name)}</div>
          <div style="font-size:12px;color:var(--text-muted)">${pl.track_count} 首歌曲</div>
        </div>
        <button class="btn-primary btn-xs" data-pid="${pl.id}">加入</button>
      </div>`
      )
      .join('');

    openModal({
      title: isArray ? `添加 ${trackOrTracks.length} 首歌曲到歌单` : `添加到歌单 · ${trackOrTracks.song_name}`,
      bodyHtml: `
        <div style="margin-bottom:12px">
          <button class="btn-ghost btn-sm" id="modal-quick-new-pl">＋ 新建歌单并加入</button>
        </div>
        <div>${itemsHtml || '<div class="empty-desc">暂无歌单</div>'}</div>
      `,
      showConfirm: false,
      onOpen: (close) => {
        document.querySelectorAll('#modal-body [data-pid]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const pid = Number(btn.dataset.pid);
            await apiJson(`/api/playlists/${pid}/tracks`, {
              method: 'POST',
              body: JSON.stringify(isArray ? { tracks: trackOrTracks } : { track: trackOrTracks }),
            });
            await Promise.all([loadPlaylists(), loadUserMarkers()]);
            refreshActiveTrackHighlights();
            toast('已加入歌单');
            close();
          });
        });
        $('modal-quick-new-pl').addEventListener('click', async () => {
          const name = prompt('请输入新歌单名称：');
          if (!name || !name.trim()) return;
          const pl = await apiJson('/api/playlists', {
            method: 'POST',
            body: JSON.stringify({ name: name.trim() }),
          });
          await apiJson(`/api/playlists/${pl.id}/tracks`, {
            method: 'POST',
            body: JSON.stringify(isArray ? { tracks: trackOrTracks } : { track: trackOrTracks }),
          });
          await Promise.all([loadPlaylists(), loadUserMarkers()]);
          refreshActiveTrackHighlights();
          toast(`已创建歌单「${pl.name}」并加入歌曲`);
          close();
        });
      },
    });
  }

  // -------------------------------------------------------------------------
  // Local Library & Downloads
  // -------------------------------------------------------------------------
  async function loadLocalTracks() {
    state.localTracks = await apiJson('/api/library');
    $('local-count-badge').textContent = state.localTracks.length;
    renderLocalTracks();
  }

  function renderLocalTracks() {
    const wrap = $('local-tracks-container');
    wrap.innerHTML = '';
    if (!state.localTracks.length) {
      wrap.innerHTML = '<div class="empty-state"><div class="empty-icon">⛁</div><div class="empty-title">本地乐库暂无歌曲</div><div class="empty-desc">搜索或浏览专辑时点击下载按钮，歌曲与歌词将自动保存到本地</div></div>';
      return;
    }
    wrap.appendChild(
      buildTrackTable(state.localTracks, {
        listId: 'local',
        showSource: true,
        rerender: renderLocalTracks,
        onRemove: async (t) => {
          await apiJson('/api/library/remove', {
            method: 'POST',
            body: JSON.stringify({ track_uid: t.track_uid, remove_file: true }),
          });
          toast(`已删除本地文件《${t.song_name}》`);
          loadLocalTracks();
        },
      })
    );
  }

  $('btn-play-all-local').addEventListener('click', () => {
    if (!state.localTracks.length) toast('本地暂无可播放歌曲');
    else playFromList(sortTrackList(state.localTracks, state.tableSorts['local']), 0);
  });
  $('btn-refresh-local').addEventListener('click', loadLocalTracks);

  async function scanLocalFolder(folderPath = '') {
    try {
      const res = await apiJson('/api/library/scan', {
        method: 'POST',
        body: JSON.stringify({ folder: folderPath, prune_missing: true }),
      });
      state.localTracks = res.tracks || [];
      $('local-count-badge').textContent = state.localTracks.length;
      renderLocalTracks();
      const s = res.summary || {};
      toast(`扫描完成：共扫描 ${s.scanned_files || 0} 个音频，新增导入 ${s.added || 0} 首，清理失效记录 ${s.pruned || 0} 条`);
      loadSettings();
    } catch (err) {
      toast(`扫描本地目录失败: ${err.message}`);
    }
  }
  $('btn-scan-local')?.addEventListener('click', () => scanLocalFolder(''));
  $('btn-import-folder')?.addEventListener('click', async () => {
    const picked = await window.pywebview?.api?.pick_folder?.();
    if (picked) {
      await scanLocalFolder(picked);
      return;
    }
    openModal({
      title: '导入本地音乐文件夹',
      bodyHtml: `<div class="modal-form"><label class="modal-label">请输入包含 FLAC / MP3 / M4A 歌曲的文件夹绝对路径</label><input id="modal-scan-folder" type="text" placeholder="例如 D:\\Music\\Lossless" /></div>`,
      confirmText: '开始扫描导入',
      onConfirm: async () => {
        const val = ($('modal-scan-folder')?.value || '').trim();
        if (!val) return false;
        await scanLocalFolder(val);
        return true;
      },
    });
  });

  function encodeShareCode(payloadObj) {
    const json = JSON.stringify(payloadObj);
    const bytes = new TextEncoder().encode(json);
    let bin = '';
    bytes.forEach((b) => { bin += String.fromCharCode(b); });
    return `MUSICBOX_SHARE_V1:${btoa(bin)}`;
  }

  function decodeShareInput(raw) {
    const text = (raw || '').trim();
    if (!text) return null;
    const marker = 'MUSICBOX_SHARE_V1:';
    const idx = text.indexOf(marker);
    if (idx >= 0) {
      let b64 = text.slice(idx + marker.length).trim().split(/\s+/)[0];
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return JSON.parse(new TextDecoder().decode(bytes));
    }
    return JSON.parse(text);
  }

  function downloadTextFile(filename, content, mime = 'application/json') {
    const blob = new Blob([content], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function openShareModal({ title, subtitle, tracks }) {
    const compactTracks = (tracks || []).map((t) => ({
      track_uid: t.track_uid,
      source: t.source || 'QQMusicClient',
      source_label: t.source_label || 'QQ音乐',
      identifier: t.identifier || '',
      song_name: t.song_name,
      singers: t.singers || '',
      singer_mid: t.singer_mid || '',
      album: t.album || '',
      album_mid: t.album_mid || '',
      duration_s: t.duration_s || 0,
      duration: t.duration || '',
      cover_url: t.cover_url || '',
    }));
    const shareObj = { title, subtitle: subtitle || '', tracks: compactTracks };
    const code = encodeShareCode(shareObj);
    const lines = compactTracks.slice(0, 30).map((t, i) => `${i + 1}. ${t.song_name} - ${t.singers}`);
    if (compactTracks.length > 30) lines.push(`...等共 ${compactTracks.length} 首`);
    const fullText = `🎵 分享歌单「${title}」（共 ${compactTracks.length} 首）\n${lines.join('\n')}\n\n[MusicBox 分享码，复制本段即可导入]\n${code}`;

    showModal({
      title: `🔗 分享歌单 · ${title}`,
      bodyHtml: `
        <p class="empty-desc" style="margin-bottom:10px">复制下方包含曲目清单与 MusicBox 分享码的内容发送给好友，或导出为歌单文件。</p>
        <textarea id="share-text-box" class="share-textarea" readonly>${escapeHtml(fullText)}</textarea>
        <div class="share-actions-row">
          <button class="btn-primary btn-sm" id="btn-copy-share-text">📋 复制分享内容</button>
          <button class="btn-ghost btn-sm" id="btn-export-share-json">💾 导出 JSON 文件</button>
          <button class="btn-ghost btn-sm" id="btn-switch-to-import">📥 导入他人分享</button>
        </div>
      `,
      showConfirm: false,
      onOpen: (close) => {
        $('btn-copy-share-text').addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(fullText);
            toast('分享内容与口令已复制到剪贴板');
          } catch {
            $('share-text-box').select();
            document.execCommand('copy');
            toast('已复制分享内容');
          }
        });
        $('btn-export-share-json').addEventListener('click', () => {
          downloadTextFile(`${title.replace(/[\\/:*?"<>|]/g, '_')}.musicbox.json`, JSON.stringify(shareObj, null, 2));
          toast('已导出歌单文件');
        });
        $('btn-switch-to-import').addEventListener('click', () => {
          close();
          openImportPlaylistModal();
        });
      },
    });
  }

  function openImportPlaylistModal() {
    showModal({
      title: '📥 导入分享歌单',
      bodyHtml: `
        <label class="modal-label">粘贴好友发来的 MusicBox 分享内容 / 分享码 / JSON：</label>
        <textarea id="import-share-box" class="share-textarea" placeholder="粘贴包含 MUSICBOX_SHARE_V1:... 的分享文本或 JSON 内容"></textarea>
        <div class="share-actions-row">
          <label class="btn-ghost btn-sm" style="cursor:pointer">
            📂 从 .json 文件读取
            <input type="file" id="import-share-file" accept=".json,.txt" style="display:none" />
          </label>
        </div>
      `,
      confirmText: '导入为新歌单',
      onOpen: () => {
        const fileIn = $('import-share-file');
        if (fileIn) {
          fileIn.addEventListener('change', async () => {
            const f = fileIn.files?.[0];
            if (!f) return;
            $('import-share-box').value = await f.text();
          });
        }
      },
      onConfirm: async () => {
        try {
          const parsed = decodeShareInput($('import-share-box').value);
          if (!parsed || !Array.isArray(parsed.tracks) || !parsed.tracks.length) {
            toast('未能识别有效歌单内容，请检查分享码或 JSON');
            return false;
          }
          const res = await apiJson('/api/playlists/import', {
            method: 'POST',
            body: JSON.stringify({
              name: parsed.title || parsed.name || '导入的分享歌单',
              description: parsed.subtitle || parsed.description || '由分享歌单导入',
              tracks: parsed.tracks,
            }),
          });
          await Promise.all([loadPlaylists(), loadUserMarkers()]);
          toast(`已导入歌单「${res.playlist.name}」（共 ${res.added} 首）`);
          openPlaylistView(res.playlist.id);
        } catch (err) {
          toast(`导入失败: ${err.message}`);
          return false;
        }
      },
    });
  }

  async function triggerDownload(track) {
    if (!track) return;
    const localSet = new Set(state.localTracks.map((x) => x.track_uid));
    if (track.is_downloaded || localSet.has(track.track_uid)) {
      toast(`《${track.song_name}》已下载到本地，无需重复下载`);
      return;
    }
    if (state.activeDownloadUids.has(track.track_uid)) {
      toast(`《${track.song_name}》正在下载中，请勿重复添加`);
      return;
    }
    try {
      const res = await apiJson('/api/downloads', {
        method: 'POST',
        body: JSON.stringify({ track }),
      });
      if (res.already_downloaded || res.already_downloading) {
        toast(res.message || `《${track.song_name}》已在下载或已存在`);
        return;
      }
      if (res.download_id) {
        state.activeDownloadUids.add(track.track_uid);
        toast(`已开始下载《${track.song_name}》`);
        ensureDownloadPolling();
      }
    } catch (err) {
      toast(err.message);
    }
  }

  async function triggerBatchDownload(tracks) {
    if (!tracks || !tracks.length) return;
    await loadDownloads();
    const localSet = new Set(state.localTracks.map((x) => x.track_uid));
    const uniqueTracks = [];
    const seen = new Set();
    let skipDownloaded = 0;
    let skipDownloading = 0;

    for (const t of tracks) {
      if (!t || !t.track_uid || seen.has(t.track_uid)) continue;
      seen.add(t.track_uid);
      if (t.is_downloaded || localSet.has(t.track_uid)) {
        skipDownloaded += 1;
      } else if (state.activeDownloadUids.has(t.track_uid)) {
        skipDownloading += 1;
      } else {
        uniqueTracks.push(t);
      }
    }

    if (!uniqueTracks.length) {
      toast(`无需重复下载（已下载 ${skipDownloaded} 首，正在下载 ${skipDownloading} 首）`);
      return;
    }

    try {
      const res = await apiJson('/api/downloads', {
        method: 'POST',
        body: JSON.stringify({ tracks: uniqueTracks }),
      });
      const added = (res.download_ids || []).length;
      const totDlSkip = skipDownloaded + (res.skipped_downloaded || 0);
      const totActiveSkip = skipDownloading + (res.skipped_downloading || 0);
      uniqueTracks.forEach((t) => state.activeDownloadUids.add(t.track_uid));
      const parts = [`已加入 ${added} 首歌曲到下载队列`];
      if (totDlSkip) parts.push(`跳过 ${totDlSkip} 首已下载`);
      if (totActiveSkip) parts.push(`跳过 ${totActiveSkip} 首正在下载`);
      toast(parts.join('，'));
      ensureDownloadPolling();
    } catch (err) {
      toast(err.message);
    }
  }

  function markDownloadsSyncedInMemory(doneList) {
    if (!doneList || !doneList.length) return false;
    let changed = false;
    const doneByUid = new Map();
    doneList.forEach((d) => {
      if (d.status === 'done' && d.track_uid) {
        doneByUid.set(d.track_uid, d.track || {});
        if (d.track?.track_uid) doneByUid.set(d.track.track_uid, d.track);
      }
    });
    if (!doneByUid.size) return false;

    const collections = [
      state.searchResults,
      state.queue,
      state.artistExplorer.songs,
      state.artistExplorer.selectedAlbum?.tracks,
      state.favPicker.curated,
      state.favPicker.songs,
    ];
    collections.forEach((arr) => {
      if (!Array.isArray(arr)) return;
      arr.forEach((t) => {
        if (!t || t.is_downloaded) return;
        const meta = doneByUid.get(t.track_uid);
        if (meta) {
          t.is_downloaded = true;
          if (meta.ext) {
            t.ext = meta.ext;
            t.lossless = Boolean(meta.lossless);
          }
          if (meta.file_size) t.file_size = meta.file_size;
          changed = true;
        }
      });
    });
    return changed;
  }

  function ensureDownloadPolling() {
    if (state.dlPollTimer) return;
    loadDownloads();
    state.dlPollTimer = setInterval(async () => {
      const list = await loadDownloads();
      if (markDownloadsSyncedInMemory(list)) {
        refreshActiveTrackHighlights();
      }
      const activeCount = list.filter((d) => ['queued', 'resolving', 'downloading'].includes(d.status)).length;
      if (activeCount === 0) {
        clearInterval(state.dlPollTimer);
        state.dlPollTimer = null;
        await loadLocalTracks();
        loadSettings();
        refreshActiveTrackHighlights();
      }
    }, 800);
  }

  async function loadDownloads() {
    const list = await apiJson('/api/downloads');
    state.activeDownloadUids = new Set(
      list.filter((d) => ['queued', 'resolving', 'downloading'].includes(d.status)).map((d) => d.track_uid)
    );
    const activeCount = state.activeDownloadUids.size;
    const badge = $('dl-count-badge');
    badge.textContent = activeCount;
    badge.classList.toggle('hidden', activeCount === 0);

    const wrap = $('downloads-list-container');
    wrap.innerHTML = '';
    if (!list.length) {
      wrap.innerHTML = '<div class="empty-state"><div class="empty-icon">↓</div><div class="empty-title">暂无下载任务</div></div>';
      return list;
    }
    list.forEach((d) => {
      const total = d.total || 0;
      const done = d.downloaded || 0;
      const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : d.status === 'done' ? 100 : 0;
      const statusText =
        d.status === 'done'
          ? `${d.from_cache ? '已从缓存移入下载目录' : '已完成'} · ${d.path || ''}`
          : d.status === 'error'
          ? `失败: ${d.message || '未知错误'}`
          : d.status === 'resolving'
          ? '正在解析无损下载地址...'
          : d.status === 'queued'
          ? '排队中...'
          : `下载中 ${pct}% (${formatBytes(done)} / ${formatBytes(total)}) · ${formatBytes(d.speed)}/s`;

      const row = document.createElement('div');
      row.className = 'dl-item';
      row.innerHTML = `
        <div class="dl-info">
          <div class="dl-title">${escapeHtml(d.name || d.track_uid)}</div>
          <div class="dl-bar-bg"><div class="dl-bar-fill" style="width:${pct}%"></div></div>
          <div class="dl-meta">${escapeHtml(statusText)}</div>
        </div>
      `;
      wrap.appendChild(row);
    });
    return list;
  }

  $('btn-refresh-downloads').addEventListener('click', loadDownloads);

  // -------------------------------------------------------------------------
  // Generic Modal
  // -------------------------------------------------------------------------
  function openModal({ title, bodyHtml, confirmText = '确定', showConfirm = true, onConfirm = null, onOpen = null }) {
    $('modal-title').textContent = title;
    $('modal-body').innerHTML = bodyHtml;
    const footer = $('modal-footer');
    footer.innerHTML = '';

    const close = () => $('modal-backdrop').classList.add('hidden');
    $('modal-close').onclick = close;
    $('modal-backdrop').onclick = (e) => {
      if (e.target === $('modal-backdrop')) close();
    };

    const cancelBtn = document.createElement('button');
    cancelBtn.className = 'btn-ghost btn-sm';
    cancelBtn.textContent = showConfirm ? '取消' : '关闭';
    cancelBtn.onclick = close;
    footer.appendChild(cancelBtn);

    if (showConfirm) {
      const okBtn = document.createElement('button');
      okBtn.className = 'btn-primary btn-sm';
      okBtn.textContent = confirmText;
      okBtn.onclick = async () => {
        if (onConfirm) {
          const ok = await onConfirm();
          if (ok !== false) close();
        } else close();
      };
      footer.appendChild(okBtn);
    }

    $('modal-backdrop').classList.remove('hidden');
    if (onOpen) onOpen(close);
  }

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    const inInput = e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA';
    if (!inInput) {
      resetImmersiveIdleTimer();
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlayPause();
        return;
      }
      if (e.key === 'ArrowLeft' && audio.duration) {
        e.preventDefault();
        audio.currentTime = Math.max(0, audio.currentTime - 5);
        return;
      }
      if (e.key === 'ArrowRight' && audio.duration) {
        e.preventDefault();
        audio.currentTime = Math.min(audio.duration, audio.currentTime + 5);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        state.lastVolume = Math.min(1, Math.round((audio.volume + 0.05) * 100) / 100);
        audio.volume = state.lastVolume;
        if ($('volume-slider')) $('volume-slider').value = state.lastVolume;
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        state.lastVolume = Math.max(0, Math.round((audio.volume - 0.05) * 100) / 100);
        audio.volume = state.lastVolume;
        if ($('volume-slider')) $('volume-slider').value = state.lastVolume;
        return;
      }
    }
    if (e.key === 'Escape') {
      const fxMenu = $('np-fx-menu');
      if (fxMenu && !fxMenu.classList.contains('hidden')) {
        hideFxMenu();
        return;
      }
      if ($('now-playing-overlay').classList.contains('open')) {
        if (state.isFullscreen) toggleAppFullscreen();
        else closeNowPlaying();
        return;
      }
      if (!$('modal-backdrop').classList.contains('hidden')) {
        $('modal-backdrop').classList.add('hidden');
        return;
      }
      if ($('queue-drawer').classList.contains('open')) {
        $('queue-drawer').classList.remove('open');
        return;
      }
      if (inInput) {
        if (e.target.classList.contains('list-filter-input') && e.target.value) {
          e.target.value = '';
          e.target.dispatchEvent(new Event('input', { bubbles: true }));
          return;
        }
        e.target.blur();
        if (!e.target.classList.contains('list-filter-input')) return;
      }
      if (canNavigateBack()) {
        e.preventDefault();
        navigateBack();
      }
    }
  });

  // -------------------------------------------------------------------------
  // Preferences
  // -------------------------------------------------------------------------
  async function loadSettings() {
    try {
      const data = await apiJson('/api/settings');
      state.settings = data;
      immersiveArt.syncEnabledEffects();
      renderPreferencesUI();
      renderEffectsStudioUI();
      if (data.cache_stats?.exceeded) {
        toast(`⚠ 缓存空间已用 ${data.cache_stats.used_gb} GB，超过 ${data.cache_stats.limit_gb} GB 上限，请前往设置调整！`);
      }
    } catch {
      // keep defaults
    }
  }

  function renderPreferencesUI() {
    const srcSelect = $('pref-default-source');
    if (srcSelect && state.sources.length) {
      srcSelect.innerHTML = state.sources
        .map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.label)}</option>`)
        .join('');
      srcSelect.value = state.settings.default_source || 'QQMusicClient';
    }
    const modeEl = $('pref-load-more-mode');
    if (modeEl) {
      modeEl.value = state.settings.auto_load_more ? 'auto' : 'manual';
    }
    const pqEl = $('pref-play-quality');
    if (pqEl) {
      pqEl.value = state.settings.play_quality || 'fast';
    }
    if ($('pref-minimize-to-tray')) {
      $('pref-minimize-to-tray').checked = state.settings.minimize_to_tray !== false;
    }
    if ($('pref-auto-evict-cache')) {
      $('pref-auto-evict-cache').checked = state.settings.auto_evict_cache !== false;
    }
    updateLyricOffsetDisplay();
    const stats = state.settings.cache_stats;
    if (stats) {
      if ($('pref-storage-root')) $('pref-storage-root').value = stats.storage_root || '';
      if ($('pref-cache-dir-text')) $('pref-cache-dir-text').textContent = `缓存文件夹：${stats.cache_dir || '--'}`;
      if ($('pref-download-dir-text')) $('pref-download-dir-text').textContent = `下载文件夹：${stats.download_dir || '--'}`;
      if ($('pref-cache-limit-gb')) $('pref-cache-limit-gb').value = stats.limit_gb ?? 10;
      const pct = stats.limit_bytes > 0 ? Math.min(100, Math.round((stats.used_bytes / stats.limit_bytes) * 100)) : 0;
      if ($('pref-cache-usage-text')) {
        const usedDisp = stats.used_bytes >= 1024 ** 3 ? `${stats.used_gb} GB` : `${stats.used_mb} MB`;
        $('pref-cache-usage-text').textContent = `缓存已用 ${usedDisp} / ${stats.limit_gb} GB（共 ${stats.file_count} 首缓存歌曲）`;
      }
      if ($('pref-download-usage-text')) {
        const dlBytes = stats.download_used_bytes || 0;
        const dlDisp = dlBytes >= 1024 ** 3 ? `${stats.download_used_gb} GB` : `${stats.download_used_mb || 0} MB`;
        $('pref-download-usage-text').textContent = `下载目录已用 ${dlDisp}（共 ${stats.download_file_count || 0} 首已下载歌曲）`;
      }
      if ($('pref-cache-bar-fill')) {
        $('pref-cache-bar-fill').style.width = `${pct}%`;
        $('pref-cache-bar-fill').classList.toggle('exceeded', Boolean(stats.exceeded));
      }
      if ($('pref-cache-warning')) {
        $('pref-cache-warning').classList.toggle('hidden', !stats.exceeded);
        if (stats.exceeded) {
          $('pref-cache-warning').textContent = `⚠ 当前缓存占用（${stats.used_gb} GB）已超过设定的 ${stats.limit_gb} GB 上限，请调高缓存上限或清理缓存文件！`;
        }
      }
    }
  }

  function renderEffectsStudioUI() {
    const cMode = state.settings.immersive_change_mode || 'intra';
    const lockedId = state.settings.locked_effect || 'curl_flow';
    const catalog = immersiveArt.getCatalog();
    const lockedMeta = catalog.find((x) => x.id === lockedId);

    document.querySelectorAll('#fx-mode-selector .fx-mode-card').forEach((card) => {
      card.classList.toggle('active', card.dataset.mode === cMode);
    });
    const pill = $('fx-locked-pill');
    if (pill) {
      pill.textContent = cMode === 'locked'
        ? `当前已固定：${lockedMeta ? lockedMeta.sceneName : lockedId}`
        : `待固定默认：${lockedMeta ? lockedMeta.sceneName : lockedId}`;
    }
    const bgMode = state.settings.immersive_bg_mode || 'auto';
    document.querySelectorAll('#fx-bg-selector .fx-bg-chip').forEach((ch) => {
      ch.classList.toggle('active', ch.dataset.bg === bgMode);
    });
    const bgPill = $('fx-bg-pill');
    if (bgPill) {
      const activeChip = document.querySelector(`#fx-bg-selector .fx-bg-chip[data-bg="${bgMode}"]`);
      bgPill.textContent = `背景引擎：${activeChip ? activeChip.textContent : bgMode}`;
    }
    document.querySelectorAll('#fx-category-tabs .chip').forEach((ch) => {
      ch.classList.toggle('active', ch.dataset.cat === (state.fxFilter || 'all'));
    });

    const fxGrid = $('pref-effects-grid');
    if (!fxGrid) return;
    const enabledSet = new Set(
      Array.isArray(state.settings.enabled_effects) && state.settings.enabled_effects.length
        ? state.settings.enabled_effects
        : catalog.filter((x) => !x.intense).map((x) => x.id)
    );
    const catFilter = state.fxFilter || 'all';
    const filtered = catalog.filter((fx) => {
      if (catFilter === 'enabled') return enabledSet.has(fx.id);
      if (catFilter === 'all') return true;
      return fx.cat === catFilter;
    });

    fxGrid.innerHTML = '';
    filtered.forEach((fx) => {
      const isOn = enabledSet.has(fx.id);
      const isPinned = cMode === 'locked' && lockedId === fx.id;
      const item = document.createElement('div');
      item.className = `fx-pref-item ${isOn ? '' : 'disabled'}`;
      item.innerHTML = `
        <div class="fx-pref-info">
          <div class="fx-pref-title">
            <span class="np-tone-dot" style="background:rgb(${fx.fallbackRgb.join(',')});color:rgb(${fx.fallbackRgb.join(',')})"></span>
            <span>${escapeHtml(fx.sceneName)}</span>
            <span class="fx-pref-tag ${fx.intense ? 'intense' : ''}">${fx.intense ? '高能摇滚' : '舒缓沉浸'}</span>
          </div>
          <div class="fx-pref-desc">${escapeHtml(fx.desc)}</div>
        </div>
        <div class="fx-pref-actions">
          <button class="fx-pin-btn ${isPinned ? 'active' : ''}" title="设为固定单一效果（曲内曲外不变）">${isPinned ? '✓ 已固定' : '📌 固定'}</button>
          <label class="fx-toggle">
            <input type="checkbox" ${isOn ? 'checked' : ''} />
            <span class="fx-toggle-slider"></span>
          </label>
        </div>
      `;
      item.querySelector('.fx-pin-btn').addEventListener('click', () => {
        const nextEnabled = new Set(enabledSet);
        nextEnabled.add(fx.id);
        savePreferences({
          immersive_change_mode: 'locked',
          locked_effect: fx.id,
          enabled_effects: Array.from(nextEnabled),
        });
      });
      const checkbox = item.querySelector('input');
      checkbox.addEventListener('change', () => {
        const next = new Set(enabledSet);
        if (checkbox.checked) next.add(fx.id);
        else {
          if (next.size <= 1) {
            checkbox.checked = true;
            toast('请至少保留一种沉浸式动态效果');
            return;
          }
          next.delete(fx.id);
        }
        savePreferences({ enabled_effects: Array.from(next) });
      });
      fxGrid.appendChild(item);
    });
  }

  document.querySelectorAll('#fx-mode-selector .fx-mode-card').forEach((card) => {
    card.addEventListener('click', () => {
      const mode = card.dataset.mode;
      const patch = { immersive_change_mode: mode };
      if (mode === 'locked' && !state.settings.locked_effect) {
        patch.locked_effect = immersiveArt.getActiveId();
      }
      savePreferences(patch);
    });
  });

  document.querySelectorAll('#fx-bg-selector .fx-bg-chip').forEach((ch) => {
    ch.addEventListener('click', () => {
      savePreferences({ immersive_bg_mode: ch.dataset.bg });
    });
  });

  document.querySelectorAll('#fx-category-tabs .chip').forEach((ch) => {
    ch.addEventListener('click', () => {
      state.fxFilter = ch.dataset.cat;
      renderEffectsStudioUI();
    });
  });

  async function savePreferences(patch) {
    try {
      const res = await apiJson('/api/settings', {
        method: 'POST',
        body: JSON.stringify(patch),
      });
      state.settings = {
        default_source: res.default_source,
        auto_load_more: res.auto_load_more,
        auto_load_dwell_ms: res.auto_load_dwell_ms,
        play_quality: res.play_quality || 'fast',
        enabled_effects: res.enabled_effects || state.settings.enabled_effects,
        immersive_change_mode: res.immersive_change_mode || state.settings.immersive_change_mode,
        locked_effect: res.locked_effect || state.settings.locked_effect,
        immersive_bg_mode: res.immersive_bg_mode || state.settings.immersive_bg_mode || 'auto',
        minimize_to_tray: res.minimize_to_tray !== undefined ? res.minimize_to_tray : state.settings.minimize_to_tray,
        auto_evict_cache: res.auto_evict_cache !== undefined ? res.auto_evict_cache : state.settings.auto_evict_cache,
        storage_root: res.storage_root ?? state.settings.storage_root,
        cache_dir: res.cache_dir || state.settings.cache_dir,
        download_dir: res.download_dir || state.settings.download_dir,
        cache_limit_gb: res.cache_limit_gb ?? state.settings.cache_limit_gb,
        cache_stats: res.cache_stats || state.settings.cache_stats,
      };
      immersiveArt.syncEnabledEffects();
      immersiveArt.refreshBackground();
      if (res.sources) {
        state.sources = res.sources;
        renderSourceChips();
      }
      renderPreferencesUI();
      renderEffectsStudioUI();
      if ($('view-search').classList.contains('active') && state.searchResults.length) {
        renderSearchResults();
      }
      if (res.cache_stats?.exceeded && patch.cache_limit_gb !== undefined) {
        toast(`⚠ 注意：当前缓存占用 ${res.cache_stats.used_gb} GB，超过新设上限 ${res.cache_stats.limit_gb} GB！`);
      } else {
        toast('设置已保存');
      }
    } catch (err) {
      toast(err.message);
    }
  }

  $('pref-default-source')?.addEventListener('change', (e) => {
    savePreferences({ default_source: e.target.value });
  });
  $('pref-load-more-mode')?.addEventListener('change', (e) => {
    savePreferences({ auto_load_more: e.target.value === 'auto' });
  });
  $('pref-play-quality')?.addEventListener('change', (e) => {
    savePreferences({ play_quality: e.target.value });
  });
  $('pref-minimize-to-tray')?.addEventListener('change', (e) => {
    savePreferences({ minimize_to_tray: Boolean(e.target.checked) });
  });
  $('pref-auto-evict-cache')?.addEventListener('change', (e) => {
    savePreferences({ auto_evict_cache: Boolean(e.target.checked) });
  });
  $('pref-fx-smooth-btn')?.addEventListener('click', () => {
    const smoothIds = immersiveArt.getCatalog().filter((x) => !x.intense).map((x) => x.id);
    savePreferences({ enabled_effects: smoothIds });
  });
  $('pref-fx-all-btn')?.addEventListener('click', () => {
    const allIds = immersiveArt.getCatalog().map((x) => x.id);
    savePreferences({ enabled_effects: allIds });
  });
  $('btn-pick-storage-root')?.addEventListener('click', async () => {
    try {
      const chosen = await window.pywebview?.api?.pick_folder?.();
      if (chosen) {
        $('pref-storage-root').value = chosen;
        await savePreferences({ storage_root: chosen });
      } else if (!window.pywebview?.api?.pick_folder) {
        toast('浏览器模式下请直接在左侧输入框填写文件夹路径并点击「应用路径」');
      }
    } catch (err) {
      toast(`选择文件夹失败: ${err.message}`);
    }
  });
  $('btn-save-storage-root')?.addEventListener('click', () => {
    const val = ($('pref-storage-root')?.value || '').trim();
    savePreferences({ storage_root: val });
  });
  $('btn-save-cache-limit')?.addEventListener('click', () => {
    const gb = Number($('pref-cache-limit-gb')?.value || 10);
    if (!Number.isFinite(gb) || gb < 0.1) {
      toast('缓存上限最少为 0.1 GB');
      return;
    }
    savePreferences({ cache_limit_gb: gb });
  });
  document.querySelectorAll('.cache-preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const gb = Number(btn.dataset.gb);
      if ($('pref-cache-limit-gb')) $('pref-cache-limit-gb').value = gb;
      savePreferences({ cache_limit_gb: gb });
    });
  });
  $('btn-clear-cache')?.addEventListener('click', async () => {
    try {
      const res = await apiJson('/api/cache/clear', { method: 'POST' });
      if (res.stats) state.settings.cache_stats = res.stats;
      renderPreferencesUI();
      toast('已清空全部缓存歌曲');
    } catch (err) {
      toast(err.message);
    }
  });

  // -------------------------------------------------------------------------
  // Init
  // -------------------------------------------------------------------------
  async function init() {
    await Promise.all([loadSources(), loadSettings(), loadPlaylists(), loadLocalTracks(), loadFavoriteArtists(), loadUserMarkers(), loadDownloads()]);
    renderPreferencesUI();
    renderEffectsStudioUI();
    restorePlaybackSnapshot();
    renderQueue();
    updateBackButtonUI();
  }
  init();
})();
