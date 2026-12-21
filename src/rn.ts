// Reexporta lo que la app usa de 'react-native', con Text y TextInput ya "tematizados"
// (Poppins/Inter). Importante: NO usamos `export * from 'react-native'`, porque eso accede a
// TODOS los exports del módulo —incluidos los obsoletos (ProgressBarAndroid, SafeAreaView,
// Clipboard, InteractionManager, PushNotificationIOS)— y sus getters imprimen warnings de
// deprecación. Reexportando solo lo necesario, esos avisos desaparecen.
export {
  ActivityIndicator,
  Alert,
  Animated,
  AppState,
  Dimensions,
  Easing,
  FlatList,
  Image,
  Keyboard,
  ImageBackground,
  LayoutAnimation,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  SectionList,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
export type {
  ImageSourcePropType,
  ImageStyle,
  NativeScrollEvent,
  NativeSyntheticEvent,
  StyleProp,
  ViewStyle,
} from 'react-native';
export { Text, TextInput } from './themedText';
