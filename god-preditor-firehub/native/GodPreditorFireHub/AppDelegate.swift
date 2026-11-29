import UIKit
import WebKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
 var window: UIWindow?
 func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
  let window = UIWindow(frame: UIScreen.main.bounds)
  window.rootViewController = HubController()
  window.overrideUserInterfaceStyle = .dark
  window.makeKeyAndVisible()
  self.window = window
  application.isIdleTimerDisabled = true
  return true
 }
 func applicationDidBecomeActive(_ application: UIApplication) { application.isIdleTimerDisabled = true }
 func applicationWillResignActive(_ application: UIApplication) { application.isIdleTimerDisabled = false }
}

final class HubController: UIViewController, WKNavigationDelegate, WKUIDelegate {
 private var webView: WKWebView!
 private var server: LoopbackServer?
 private let badge = UIImageView(image: UIImage(named: "LaunchBadge"))
 override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }
 override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .portrait }
 override func viewDidLoad() {
  super.viewDidLoad()
  view.backgroundColor = .black
  let configuration = WKWebViewConfiguration()
  configuration.allowsInlineMediaPlayback = true
  configuration.mediaTypesRequiringUserActionForPlayback = []
  configuration.defaultWebpagePreferences.allowsContentJavaScript = true
  webView = WKWebView(frame: .zero, configuration: configuration)
  webView.translatesAutoresizingMaskIntoConstraints = false
  webView.navigationDelegate = self
  webView.uiDelegate = self
  webView.isOpaque = false
  webView.backgroundColor = .black
  webView.scrollView.backgroundColor = .black
  webView.scrollView.bounces = false
  webView.scrollView.contentInsetAdjustmentBehavior = .never
  webView.allowsBackForwardNavigationGestures = false
  view.addSubview(webView)
  let safeArea = view.safeAreaLayoutGuide
  NSLayoutConstraint.activate([
   webView.topAnchor.constraint(equalTo: safeArea.topAnchor), webView.bottomAnchor.constraint(equalTo: safeArea.bottomAnchor),
   webView.leadingAnchor.constraint(equalTo: safeArea.leadingAnchor),webView.trailingAnchor.constraint(equalTo: safeArea.trailingAnchor)
  ])
  badge.translatesAutoresizingMaskIntoConstraints = false
  badge.contentMode = .scaleAspectFit
  view.addSubview(badge)
  NSLayoutConstraint.activate([badge.centerXAnchor.constraint(equalTo: view.centerXAnchor),badge.centerYAnchor.constraint(equalTo: view.centerYAnchor),badge.widthAnchor.constraint(equalToConstant: 280),badge.heightAnchor.constraint(equalTo: badge.widthAnchor)])
  guard let folder = Bundle.main.resourceURL?.appendingPathComponent("WebRoot",isDirectory: true) else { showError();return }
  do {
   let server = try LoopbackServer(root: folder)
   self.server = server
   server.start { [weak self] result in
    DispatchQueue.main.async {
     guard let self = self else { return }
     switch result { case .success(let url): self.webView.load(URLRequest(url: url));case .failure: self.showError() }
    }
   }
  } catch { showError() }
 }
 private func showError() {
  badge.isHidden = true
  let label = UILabel();label.text = "Не удалось открыть приложение";label.textColor = .white;label.textAlignment = .center
  label.translatesAutoresizingMaskIntoConstraints = false;view.addSubview(label)
  NSLayoutConstraint.activate([label.centerXAnchor.constraint(equalTo:view.centerXAnchor),label.centerYAnchor.constraint(equalTo:view.centerYAnchor)])
 }
 func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) { badge.isHidden = true }
 func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { badge.isHidden = true }
 func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { badge.isHidden = true }
 func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }
 func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
  if let url = navigationAction.request.url { UIApplication.shared.open(url) }
  return nil
 }
}
