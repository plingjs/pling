/**
 * 动作「形状」：把元素级 id 收敛成它所属的那一类动作。
 *
 *   approve@order:SO-1001  →  approve@order:
 *   remove@order:SO-1001   →  remove@order:
 *   toggle_sort            →  toggle_sort
 *
 * 为什么需要它：pageelf 的 id 是**元素级**的（每行一个），一个 42 行列表就有 84 个 id。
 * 如果「本次会话内始终允许」按 id 记，用户点一次只授权了一行，等于没授权；
 * 按形状记才符合人的直觉：「允许审批订单」= 允许审批所有订单行。
 *
 * 风险边界：形状带着「动词 + 作用域」前缀，所以不会把「审批」和「删除」混成一类；
 * 而 danger 动作本来就不提供「始终允许」，所以最危险的那一类永远只批本次。
 */
export function actionShapeOf(id: string): string {
  const colon = id.lastIndexOf(":");
  return colon >= 0 ? id.slice(0, colon + 1) : id;
}
