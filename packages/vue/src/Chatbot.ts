import {
  defineComponent,
  h,
  inject,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
  type InjectionKey,
  type PropType,
} from "vue";

import {
  chatbotIdentity,
  createChatbot,
  type ChatbotInstance,
  type ChatbotLauncher,
  type ChatbotOptions,
  type ChatbotText,
  type ChatbotTheme,
  type ChatbotTrigger,
  type ChatColorScheme,
  type ChatStorage,
} from "@veloquix/chatbot";

/** Where the plugin keeps the options given to `app.use`, for every `<VeloquixChatbot />` to start from. */
export const chatbotDefaultsKey: InjectionKey<Partial<ChatbotOptions>> = Symbol("veloquix-chatbot");

const text = { type: String, default: undefined };
const flag = { type: Boolean, default: undefined };
const number = { type: Number, default: undefined };
const fn = <T>() => ({ type: Function as PropType<T>, default: undefined });

/**
 * One prop per widget option. Booleans default to undefined rather than Vue's false, so "not given" stays
 * distinguishable from "off" and the plugin's defaults can fill it in.
 */
const optionProps = {
  channelId: text,
  /** Deprecated: public channels need no token. Still accepted so existing templates keep working. */
  browserToken: text,
  endpoint: text,
  sessionUrl: text,
  openSession: fn<NonNullable<ChatbotOptions["openSession"]>>(),
  credentials: { type: String as PropType<RequestCredentials>, default: undefined },
  prepareRequest: fn<NonNullable<ChatbotOptions["prepareRequest"]>>(),
  fetch: fn<typeof globalThis.fetch>(),
  passStorage: { type: Object as PropType<ChatStorage>, default: undefined },
  requestPass: fn<NonNullable<ChatbotOptions["requestPass"]>>(),
  metadata: { type: Object as PropType<Record<string, string>>, default: undefined },
  idleTimeoutMinutes: number,
  idleWarningMinutes: number,
  display: { type: String as PropType<NonNullable<ChatbotOptions["display"]>>, default: undefined },
  target: { type: [String, Object] as PropType<string | HTMLElement>, default: undefined },
  position: { type: String as PropType<NonNullable<ChatbotOptions["position"]>>, default: undefined },
  launcher: { type: [Boolean, Object] as PropType<boolean | ChatbotLauncher>, default: undefined },
  trigger: { type: [String, Object, Array] as PropType<ChatbotTrigger | ChatbotTrigger[]>, default: undefined },
  open: flag,
  onOpenChange: fn<(open: boolean) => void>(),
  title: text,
  greeting: text,
  supportEmail: text,
  showMenu: flag,
  colorScheme: { type: String as PropType<ChatColorScheme>, default: undefined },
  theme: { type: Object as PropType<ChatbotTheme>, default: undefined },
  text: { type: Object as PropType<Partial<ChatbotText>>, default: undefined },
  className: text,
  persist: flag,
  storage: { type: Object as PropType<ChatStorage>, default: undefined },
  createClient: fn<NonNullable<ChatbotOptions["createClient"]>>(),
} satisfies { [K in keyof Required<ChatbotOptions>]: unknown };

const optionNames = Object.keys(optionProps) as Array<keyof typeof optionProps>;

/**
 * The Veloquix chat. Floating displays (the default) draw themselves at the end of the page's body and this
 * component renders nothing where it stands, so it can go anywhere in your app; `display="inline"` renders
 * an element here and fills it (give it a height).
 *
 * Every widget option is a prop. `v-model:open` follows the chat opening and closing. Options given to the
 * plugin (`app.use(VeloquixChatbot, { … })`) are the defaults; props win over them.
 *
 * It is safe to render on a server: the widget is only created in the browser, after mounting.
 */
export const Chatbot = defineComponent({
  name: "VeloquixChatbot",
  props: {
    ...optionProps,
    /** Whether the chat starts open, when `open` is left to the widget. */
    defaultOpen: flag,
  },
  emits: {
    /** The chat opened or closed. */
    "update:open": (open: boolean) => typeof open === "boolean",
    /** The widget is on the page. */
    ready: (chatbot: ChatbotInstance) => chatbot !== undefined,
  },
  setup(props, { emit, expose }) {
    const defaults = inject(chatbotDefaultsKey, {});
    const host = ref<HTMLElement | null>(null);
    let instance: ChatbotInstance | undefined;

    /** Props over the plugin's defaults, with every option named so one that was taken away is cleared. */
    const options = (): ChatbotOptions => {
      const merged: Record<string, unknown> = {};
      for (const name of optionNames) {
        merged[name] = props[name] ?? defaults[name];
      }
      merged.onOpenChange = (open: boolean) => {
        emit("update:open", open);
        (props.onOpenChange ?? defaults.onOpenChange)?.(open);
      };
      return merged as ChatbotOptions;
    };

    const create = () => {
      const wanted = options();
      try {
        instance = createChatbot({
          ...wanted,
          target: wanted.display === "inline" ? (host.value ?? undefined) : wanted.target,
          open: wanted.open ?? props.defaultOpen,
        });
      } catch (error) {
        // A chat that can't start must not take the page down with it.
        console.error(error instanceof Error ? error.message : error);
        return;
      }
      emit("ready", instance);
    };

    const destroy = () => {
      instance?.destroy();
      instance = undefined;
    };

    onMounted(create);
    onBeforeUnmount(destroy);

    // A new identity (channel, way in, inline or floating) is a new chat.
    watch(
      () => chatbotIdentity(options()),
      () => {
        destroy();
        create();
      },
      { flush: "post" },
    );

    // Anything else changes in place. The widget acts only on what is different.
    watch(
      options,
      (next) => {
        const changes: Partial<ChatbotOptions> = { ...next };
        delete changes.target;
        if (typeof changes.open !== "boolean") {
          delete changes.open;
        }
        instance?.update(changes);
      },
      { deep: true, flush: "post" },
    );

    expose({
      open: () => instance?.open(),
      close: () => instance?.close(),
      toggle: () => instance?.toggle(),
      /** The widget itself, once it is on the page: `instance().controller` is the conversation. */
      instance: () => instance,
    });

    return () => ((props.display ?? defaults.display) === "inline" ? h("div", { ref: host, class: "vq-chatbot-host" }) : null);
  },
});

/** What a template ref to `<VeloquixChatbot />` gives you. */
export type ChatbotExposed = {
  open(): void;
  close(): void;
  toggle(): void;
  instance(): ChatbotInstance | undefined;
};
